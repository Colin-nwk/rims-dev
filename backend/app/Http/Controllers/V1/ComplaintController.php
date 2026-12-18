<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\MarkComplaintReadRequest;
use App\Http\Requests\StoreComplaintMessageRequest;
use App\Http\Requests\StoreComplaintRequest;
use App\Http\Requests\UpdateComplaintStatusRequest;
use App\Models\Complaint;
use App\Models\ComplaintMessage;
use App\Models\ComplaintRead;
use App\Models\Staff;
use App\Models\User;
use App\Support\ComplaintUnreadCache;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ComplaintController extends Controller
{
    use ApiResponseTrait;

    private const MAX_PER_PAGE = 50;

    private const MAX_MESSAGES_PER_POLL = 100;

    private const STATUSES = ['open', 'in-progress', 'resolved', 'escalated'];

    /**
     * The ticket list. Messages are not loaded here: the list shows none of them, and the open
     * ticket fetches its own thread.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $onlyMine = $request->boolean('mine');
        $asManager = $this->canReplyToOthers($user);

        $filters = $request->only(['search', 'status', 'priority', 'category', 'created_from', 'created_to', 'sort', 'sort_dir'])
            + ['sort' => 'updated_at', 'sort_dir' => 'desc'];

        $scoped = fn () => Complaint::query()
            ->visibleTo($user, $onlyMine)
            ->createdInLocation($request->only(['state_id', 'zone_id', 'prison_id']));

        $countsByStatus = $scoped()
            ->filter(collect($filters)->except('status')->all())
            ->reorder()
            ->select('complaints.status')
            ->selectRaw('count(*) as total')
            ->groupBy('complaints.status')
            ->pluck('total', 'status');

        $perPage = min(max((int) $request->query('per_page', 15), 1), self::MAX_PER_PAGE);

        $complaints = $scoped()
            ->filter($filters)
            ->withCreatorName()
            ->withUnreadFlagFor($user, $asManager)
            ->paginate($perPage);

        $complaints->getCollection()->each(
            fn (Complaint $complaint) => $complaint->setAttribute('is_mine', $complaint->isCreatedBy($user))
        );

        $statusCounts = ['all' => 0];
        foreach (self::STATUSES as $status) {
            $statusCounts[$status] = (int) ($countsByStatus[$status] ?? 0);
            $statusCounts['all'] += $statusCounts[$status];
        }

        return $this->collectionResponse([...$complaints->toArray(), 'status_counts' => $statusCounts]);
    }

    /**
     * The number of tickets with messages the user has not seen yet (the Help Desk menu badge).
     */
    public function unreadCount(Request $request): JsonResponse
    {
        $user = $request->user();

        $unread = ComplaintUnreadCache::remember($user, fn (): int => Complaint::query()
            ->visibleTo($user)
            ->hasUnreadFor($user, $this->canReplyToOthers($user))
            ->count());

        return $this->successResponse(['unread' => $unread]);
    }

    public function store(StoreComplaintRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $creator = $request->user();

        $complaint = DB::transaction(function () use ($validated, $creator): Complaint {
            $complaint = Complaint::create([
                'subject' => $validated['subject'],
                'category' => $validated['category'],
                'priority' => $validated['priority'] ?? 'medium',
                'status' => 'open',
                'created_by' => $creator->id,
                'created_by_type' => get_class($creator),
            ]);

            $complaint->messages()->create([
                'sender_id' => $creator->id,
                'sender_type' => get_class($creator),
                'content' => $this->plainTextToHtml($validated['message']),
                'is_system' => false,
            ]);

            return $complaint;
        });

        return $this->successResponse($this->presentDetail($complaint, $creator), 'Complaint created successfully', 201);
    }

    public function show(Request $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();
        $this->ensureVisible($complaint, $user);

        return $this->successResponse($this->presentDetail($complaint, $user));
    }

    /**
     * Messages newer than after_id, plus the ticket's current status. The open chat calls this
     * every few seconds, so it answers with an empty list when nothing has changed.
     */
    public function messagesSince(Request $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();
        $this->ensureVisible($complaint, $user);

        $messages = $complaint->messages()
            ->where('id', '>', max(0, (int) $request->query('after_id', 0)))
            ->when(! $this->canSeeInternalNotes($user, $complaint), fn ($query) => $query->where('is_internal', false))
            ->with($this->senderRelation())
            ->limit(self::MAX_MESSAGES_PER_POLL)
            ->get();

        $this->markOwnMessages($messages, $user);

        return $this->successResponse([
            'messages' => $messages,
            'status' => $complaint->status,
            'updated_at' => $complaint->updated_at,
        ]);
    }

    /**
     * Moves the user's read pointer for this ticket forward (never backwards).
     */
    public function markRead(MarkComplaintReadRequest $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();
        $this->ensureVisible($complaint, $user);

        $newestMessageId = (int) ComplaintMessage::query()->where('complaint_id', $complaint->id)->max('id');
        $lastRead = min((int) $request->validated('last_message_id'), $newestMessageId);

        $pointer = ComplaintRead::query()->firstOrNew([
            'complaint_id' => $complaint->id,
            'reader_type' => get_class($user),
            'reader_id' => $user->getKey(),
        ]);

        if ($lastRead > (int) $pointer->last_read_message_id) {
            $pointer->last_read_message_id = $lastRead;

            try {
                $pointer->save();
            } catch (UniqueConstraintViolationException) {
                // Two requests created the pointer at once; the other one already moved it.
            }
        }

        return $this->successResponse(['last_read_message_id' => max($lastRead, (int) $pointer->last_read_message_id)]);
    }

    /**
     * Changes the status and records who did it as a system message, in one step.
     */
    public function updateStatus(UpdateComplaintStatusRequest $request, Complaint $complaint): JsonResponse
    {
        $this->authorize('complaint.resolve', $complaint);

        $user = $request->user();
        $status = $request->validated('status');
        $systemMessage = null;

        if ($status !== $complaint->status) {
            $systemMessage = DB::transaction(function () use ($complaint, $status, $user): ComplaintMessage {
                $complaint->update(['status' => $status]);

                return $complaint->messages()->create([
                    'sender_id' => $user->id,
                    'sender_type' => get_class($user),
                    'content' => $this->statusNote($status, $this->displayName($user)),
                    'is_system' => true,
                ]);
            });

            $systemMessage->load($this->senderRelation());
            $systemMessage->setAttribute('is_own', true);
        }

        return $this->successResponse([
            'status' => $complaint->status,
            'updated_at' => $complaint->updated_at,
            'message' => $systemMessage,
        ], 'Status updated successfully');
    }

    public function addMessage(StoreComplaintMessageRequest $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();
        $this->ensureVisible($complaint, $user);

        $isCreator = $complaint->isCreatedBy($user);

        if (! $isCreator && ! $this->canReplyTo($user, $complaint)) {
            return $this->errorResponse('You do not have permission to reply to this ticket.', 403);
        }

        $message = DB::transaction(function () use ($request, $complaint, $user, $isCreator): ComplaintMessage {
            $message = $complaint->messages()->create([
                'sender_id' => $user->id,
                'sender_type' => get_class($user),
                'content' => $this->plainTextToHtml($request->validated('content')),
                // Internal notes are for the team only, so the person who filed the ticket cannot write them.
                'is_internal' => ! $isCreator && $request->boolean('is_internal'),
                'is_system' => false,
            ]);

            // A reply on an open or resolved ticket puts it back in progress.
            $complaint->status = in_array($complaint->status, ['open', 'resolved'], true) ? 'in-progress' : $complaint->status;
            $complaint->updated_at = now();
            $complaint->save();

            return $message;
        });

        $message->load($this->senderRelation());
        $message->setAttribute('is_own', true);

        return $this->successResponse([
            'message' => $message,
            'status' => $complaint->status,
            'updated_at' => $complaint->updated_at,
        ], 'Message sent successfully');
    }

    public function destroy(Complaint $complaint): JsonResponse
    {
        $this->authorize('complaint.delete', $complaint);

        $complaint->delete();

        return $this->successResponse(null, 'Complaint deleted successfully');
    }

    /**
     * Store a public complaint (no authentication required)
     * Validates staff identity via service_no and ippis
     */
    public function storePublic(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'first_name' => 'required|string|max:255',
            'other_names' => 'nullable|string|max:255',
            'last_name' => 'required|string|max:255',
            'phone_number' => 'nullable|string|max:20',
            'ippis' => 'required|string|max:50',
            'service_no' => 'required|string|max:50',
            'email' => 'nullable|email|max:255',
            'related_to' => 'required|string|max:100',
            'subject' => 'required|string|max:255',
            'message' => 'required|string|max:5000',
        ]);

        // Verify staff exists with matching service_no AND ippis
        $staff = Staff::where('service_no', $validated['service_no'])
            ->where('ippis', $validated['ippis'])
            ->first();

        if (! $staff) {
            return $this->errorResponse('Staff record not found. Please verify your Service Number and IPPIS.', 404);
        }

        // Create complaint with staff as creator, status escalated
        $complaint = Complaint::create([
            'subject' => $validated['subject'],
            'category' => 'Other',
            'priority' => 'medium',
            'status' => 'escalated',
            'created_by' => $staff->id,
            'created_by_type' => Staff::class,
        ]);

        // Format the first message with all details
        $formattedMessage = $this->formatPublicComplaintMessage($validated);

        $complaint->messages()->create([
            'sender_id' => $staff->id,
            'sender_type' => Staff::class,
            'content' => $formattedMessage,
            'is_internal' => false,
        ]);

        // The caller is not signed in: confirm the ticket without returning the staff record.
        return $this->successResponse([
            'id' => $complaint->id,
            'subject' => $complaint->subject,
            'status' => $complaint->status,
        ], 'Complaint submitted successfully', 201);
    }

    /**
     * A ticket the user may not see is reported as missing, so ids cannot be probed.
     */
    private function ensureVisible(Complaint $complaint, Model $user): void
    {
        abort_unless(
            Complaint::query()->visibleTo($user)->whereKey($complaint->getKey())->exists(),
            404,
            'The ticket could not be found. It may have been removed.'
        );
    }

    /**
     * People who can reply to or resolve tickets act as the help desk team.
     */
    private function canReplyToOthers(Model $user): bool
    {
        return $user->can('complaint.reply') || $user->can('complaint.resolve');
    }

    private function canReplyTo(Model $user, Complaint $complaint): bool
    {
        return $user->can('complaint.reply', $complaint) || $user->can('complaint.resolve', $complaint);
    }

    /**
     * Internal notes are for the help desk team only: not for the person who filed the ticket,
     * and not for anyone else who can merely view it (for instance a colleague at the same prison).
     */
    private function canSeeInternalNotes(Model $user, Complaint $complaint): bool
    {
        return ! $complaint->isCreatedBy($user) && $this->canReplyTo($user, $complaint);
    }

    /**
     * The ticket with its thread, ready for the chat. The person who filed it never receives
     * internal notes.
     *
     * @return array<string, mixed>
     */
    private function presentDetail(Complaint $complaint, Model $user): array
    {
        $complaint->load([
            'creator' => fn (MorphTo $creator) => $creator->constrain([
                Staff::class => fn ($staff) => $staff->select(['id', 'first_name', 'surname']),
                User::class => fn ($admin) => $admin->select(['id', 'name']),
            ]),
            'messages' => fn ($messages) => $messages->when(
                ! $this->canSeeInternalNotes($user, $complaint),
                fn ($query) => $query->where('is_internal', false)
            ),
            'messages.sender' => $this->senderRelation()['sender'],
        ]);

        $this->markOwnMessages($complaint->messages, $user);
        $complaint->setAttribute('is_mine', $complaint->isCreatedBy($user));

        return $complaint->toArray();
    }

    /**
     * Eager load for message senders: the chat only needs their name.
     *
     * @return array<string, \Closure>
     */
    private function senderRelation(): array
    {
        return [
            'sender' => fn (MorphTo $sender) => $sender->constrain([
                Staff::class => fn ($staff) => $staff->select(['id', 'first_name', 'surname']),
                User::class => fn ($admin) => $admin->select(['id', 'name']),
            ]),
        ];
    }

    /**
     * @param  iterable<int, ComplaintMessage>  $messages
     */
    private function markOwnMessages(iterable $messages, Model $user): void
    {
        foreach ($messages as $message) {
            $message->setAttribute('is_own', $message->isSentBy($user));
        }
    }

    private function displayName(Model $user): string
    {
        if ($user instanceof User) {
            return (string) $user->name;
        }

        return trim("{$user->first_name} {$user->surname}");
    }

    private function statusNote(string $status, string $name): string
    {
        $name = e($name);

        return match ($status) {
            'resolved' => "Ticket marked as Resolved by {$name}",
            'escalated' => "Ticket escalated by {$name}",
            'in-progress' => "Ticket marked as In Progress by {$name}",
            default => "Ticket reopened by {$name}",
        };
    }

    /**
     * Chat messages are shown as HTML, so text typed by people is escaped here once.
     */
    private function plainTextToHtml(string $text): string
    {
        return nl2br(e(trim($text)));
    }

    /**
     * Format the public complaint message with all form details
     */
    private function formatPublicComplaintMessage(array $data): string
    {
        // Optional fields may be left out of the request entirely.
        $data += ['other_names' => '', 'phone_number' => '', 'email' => ''];

        // Sanitize all inputs to prevent XSS
        $sanitizedData = array_map(fn ($value) => htmlspecialchars((string) $value), $data);

        $fullName = trim("{$sanitizedData['first_name']} {$sanitizedData['other_names']} {$sanitizedData['last_name']}");

        $message = '<div style="margin-bottom: 16px;">';
        $message .= '<p><strong>Contact Information:</strong></p>';
        $message .= '<ul style="margin: 8px 0; padding-left: 20px;">';
        $message .= "<li><strong>Name:</strong> {$fullName}</li>";
        $message .= "<li><strong>Service Number:</strong> {$sanitizedData['service_no']}</li>";
        $message .= "<li><strong>IPPIS:</strong> {$sanitizedData['ippis']}</li>";

        if (! empty($sanitizedData['phone_number'])) {
            $message .= "<li><strong>Phone:</strong> {$sanitizedData['phone_number']}</li>";
        }
        if (! empty($sanitizedData['email'])) {
            $message .= "<li><strong>Email:</strong> {$sanitizedData['email']}</li>";
        }

        $message .= '</ul>';
        $message .= "<p><strong>Related To:</strong> {$sanitizedData['related_to']}</p>";
        $message .= '</div>';
        $message .= '<div style="border-top: 1px solid #e5e7eb; padding-top: 16px;">';
        $message .= '<p><strong>Message:</strong></p>';
        // The message is plain text: escape it and keep the writer's line breaks.
        $message .= $this->plainTextToHtml((string) $data['message']);
        $message .= '</div>';

        return $message;
    }
}
