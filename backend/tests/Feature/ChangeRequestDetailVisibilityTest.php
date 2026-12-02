<?php

namespace Tests\Feature;

use App\Models\ChangeRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class ChangeRequestDetailVisibilityTest extends TestCase
{
    use RefreshDatabase;

    public function test_detail_is_hidden_from_users_who_cannot_see_the_request(): void
    {
        $requester = User::factory()->create();
        $ownRequest = ChangeRequest::factory()->create([
            'requested_by_id' => $requester->id,
            'requested_by_type' => User::class,
        ]);
        $someoneElsesRequest = ChangeRequest::factory()->create([
            'requested_by_id' => User::factory()->create()->id,
            'requested_by_type' => User::class,
        ]);

        Gate::define('change_request.view_all', fn () => false);
        $this->actingAs($requester);

        $this->getJson('/api/v1/change-requests/'.$ownRequest->id)->assertOk()->assertJsonPath('data.id', $ownRequest->id);
        $this->getJson('/api/v1/change-requests/'.$someoneElsesRequest->id)->assertNotFound();
    }
}
