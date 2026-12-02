<?php

namespace App\Services;

use App\Models\ChangeRequest;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Support\ListPageSize;
use Exception;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class StaffDocumentService extends BaseService
{
    /**
     * Create document record
     */
    public function create(array $data): StaffDocument
    {
        return DB::transaction(function () use ($data) {
            return StaffDocument::create($data);
        });
    }

    /**
     * Update document record
     *
     * @param  int|string  $id
     */
    public function update($id, array $data): StaffDocument
    {
        return DB::transaction(function () use ($id, $data) {
            $document = $this->find($id);

            // If updating with a new file and old file exists, delete old file
            if (isset($data['file_path']) && $document->file_path && $data['file_path'] !== $document->file_path) {
                $this->deleteFile($document->file_path);
            }

            $document->update($data);

            return $document->fresh();
        });
    }

    /**
     * Delete document record
     *
     * @param  int|string  $id
     */
    public function delete($id): bool
    {
        return DB::transaction(function () use ($id) {
            $document = $this->find($id);

            $this->clearRelatedChangeRequestFileFields($document);

            // Delete associated file if exists
            if ($document->file_path) {
                $this->deleteFile($document->file_path);
            }

            return $document->delete();
        });
    }

    /**
     * Verify document
     */
    public function verify($id, $verifier): StaffDocument
    {
        return DB::transaction(function () use ($id, $verifier) {
            $document = $this->find($id);

            $document->update([
                'verification_status' => 'verified',
                'verifier_id' => $verifier->getKey(),
                'verifier_type' => $verifier->getMorphClass(),
                'verified_at' => now(),
                'rejection_reason' => null,
            ]);

            return $document;
        });
    }

    /**
     * Reject document
     */
    public function reject($id, $verifier, $reason): StaffDocument
    {
        return DB::transaction(function () use ($id, $verifier, $reason) {
            $document = $this->find($id);

            $document->update([
                'verification_status' => 'rejected',
                'verifier_id' => $verifier->getKey(),
                'verifier_type' => $verifier->getMorphClass(),
                'verified_at' => now(), // Still track when the decision was made
                'rejection_reason' => $reason,
            ]);

            return $document;
        });
    }

    /**
     * Find document record by ID
     *
     * @param  int|string  $id
     */
    public function find($id): StaffDocument
    {
        return StaffDocument::with(['staff.presentRank', 'staff.initialRank', 'verifier'])->findOrFail($id);
    }

    /**
     * List document records with filters
     *
     * @return \Illuminate\Contracts\Pagination\LengthAwarePaginator
     */
    public function all(array $filters = [])
    {
        return StaffDocument::with(['staff.presentRank', 'staff.initialRank', 'verifier'])
            ->filter($filters)
            ->paginate($filters['per_page'] ?? 15);
    }

    /**
     * Paginated list for the documents pages: only the staff columns a row shows, ranks and
     * verifiers loaded up front (no query per row), and a capped page size.
     *
     * @return \Illuminate\Contracts\Pagination\LengthAwarePaginator
     */
    public function listPage(array $filters = [])
    {
        $page = StaffDocument::with([...Staff::listRowRelation(), 'verifier'])
            ->filter($filters)
            ->paginate(ListPageSize::from($filters));

        Staff::trimListRowAppends($page->getCollection());
        foreach ($page->getCollection() as $document) {
            if ($document->verifier instanceof Staff) {
                $document->verifier->setAppends([]);
            }
        }

        return $page;
    }

    /**
     * Number of documents per verification status for the same filters (status filter ignored).
     *
     * @return array{pending: int, verified: int, rejected: int, all: int}
     */
    public function statusCounts(array $filters): array
    {
        $filters = collect($filters)->except(['verification_status', 'sort', 'sort_dir', 'page', 'per_page'])->all();

        $counts = StaffDocument::query()
            ->filter($filters)
            ->reorder()
            ->selectRaw('verification_status, count(*) as total')
            ->groupBy('verification_status')
            ->pluck('total', 'verification_status');

        $result = [
            'pending' => (int) ($counts['pending'] ?? 0),
            'verified' => (int) ($counts['verified'] ?? 0),
            'rejected' => (int) ($counts['rejected'] ?? 0),
        ];
        $result['all'] = (int) $counts->sum();

        return $result;
    }

    /**
     * List document records with filters and relationships
     *
     * @return \Illuminate\Contracts\Pagination\LengthAwarePaginator
     */
    public function allWithRelationships(array $filters = [])
    {
        return StaffDocument::with(['staff.presentRank', 'staff.initialRank', 'verifier'])
            ->filter($filters)
            ->paginate($filters['per_page'] ?? 15);
    }

    /**
     * Execute Change Request for document records
     *
     * @param  \App\Models\ChangeRequest  $request
     */
    public function executeRequest($request): StaffDocument
    {
        $data = $request->data;

        if ($request->type === 'CREATE') {
            return $this->create($data);
        } elseif ($request->type === 'UPDATE') {
            return $this->update($request->model_id, $data);
        }

        throw new Exception('Invalid request type: '.$request->type);
    }

    /**
     * Delete a file from storage once the surrounding transaction commits, so a rolled-back
     * change never leaves a record pointing at a file that is already gone.
     */
    protected function deleteFile(string $path): void
    {
        DB::afterCommit(function () use ($path): void {
            try {
                Storage::disk('public')->delete($path);
            } catch (\Throwable $e) {
                report($e);
            }
        });
    }

    /**
     * Clear file references from related change requests when a document is deleted.
     */
    protected function clearRelatedChangeRequestFileFields(StaffDocument $document): void
    {
        if (! $document->file_path) {
            return;
        }

        $filePath = $document->file_path;
        $fileKeys = ['file_path', 'url', 'certificate_url', 'photo'];

        $requests = ChangeRequest::query()
            ->where('model_type', StaffDocument::class)
            ->where(function ($query) use ($document, $filePath) {
                $query->where('model_id', $document->id)
                    ->orWhere('data->file_path', $filePath)
                    ->orWhere('data->url', $filePath)
                    ->orWhere('data->certificate_url', $filePath)
                    ->orWhere('data->photo', $filePath);
            })
            ->get();

        foreach ($requests as $request) {
            $data = $request->data ?? [];
            if (! is_array($data)) {
                continue;
            }

            $hasChanges = false;
            foreach ($fileKeys as $key) {
                if (isset($data[$key]) && $data[$key] === $filePath) {
                    $data[$key] = null;
                    $hasChanges = true;
                }
            }

            if ($hasChanges) {
                $request->data = $data;
                $request->save();
            }
        }
    }
}
