<?php

namespace App\Traits;

/**
 * Role scope is checked as "any of prison, state or zone matches", so storing a zone next
 * to a custodial center would quietly widen the role to the whole zone. Keep only the most
 * specific level chosen, and none at all for full-access roles.
 *
 * A limited role with no place at all is allowed: it only reaches each holder's own
 * records (the seeded "staff" self-service role works this way).
 */
trait NormalizesRoleScope
{
    protected function normalizeRoleScope(): void
    {
        if (! $this->hasAny(['prison_id', 'state_id', 'zone_id', 'scopeless'])) {
            return;
        }

        if ($this->boolean('scopeless')) {
            $this->merge(['prison_id' => null, 'state_id' => null, 'zone_id' => null]);

            return;
        }

        $prisonId = $this->input('prison_id') ?: null;
        $stateId = $prisonId ? null : ($this->input('state_id') ?: null);
        $zoneId = ($prisonId || $stateId) ? null : ($this->input('zone_id') ?: null);

        $this->merge(['prison_id' => $prisonId, 'state_id' => $stateId, 'zone_id' => $zoneId]);
    }
}
