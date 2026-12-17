<?php

namespace App\Traits;

use Illuminate\Database\Eloquent\Builder;

trait FilterableTrait
{
    /**
     * Scope a query to filter results.
     *
     * @return Builder
     */
    public function scopeFilter(Builder $query, array $filters)
    {
        // 1. Search
        if (isset($filters['search']) && is_string($filters['search']) && trim($filters['search']) !== '') {
            $this->applySearch($query, trim($filters['search']));
        }

        // 2. Exact Filters & Custom Methods
        // Define allowable filters in $filterable property on model
        $filterable = $this->filterable ?? [];
        foreach ($filters as $key => $value) {
            // Check for custom filter method: filterKeyName($query, $value)
            $method = 'filter'.\Illuminate\Support\Str::studly($key);
            if (method_exists($this, $method)) {
                $this->{$method}($query, $value);

                continue;
            }

            if (in_array($key, $filterable) && ! is_null($value) && $value !== '') {
                $query->where($key, $value);
            }
        }

        // 3. Sorting (e.g. ?sort=created_at&sort_dir=desc). Unknown columns or directions
        // fall back to the default order instead of failing the request.
        $sort = $filters['sort'] ?? null;
        if (is_string($sort) && $this->isSortableColumn($sort)) {
            $direction = strtolower((string) ($filters['sort_dir'] ?? 'asc')) === 'desc' ? 'desc' : 'asc';
            $query->orderBy($sort, $direction);
        } else {
            $query->latest();
        }

        // Rows created in the same second would otherwise swap places between pages.
        $query->orderBy($this->getQualifiedKeyName(), 'desc');

        return $query;
    }

    /**
     * One OR group: own columns use LIKE, and columns on the same relation share a single
     * EXISTS subquery (e.g. 'staff.surname' and 'staff.first_name').
     */
    protected function applySearch(Builder $query, string $search): void
    {
        $term = '%'.addcslashes($search, '%_\\').'%';
        $ownColumns = [];
        $relationColumns = [];

        foreach ($this->searchable ?? [] as $field) {
            if (str_contains($field, '.')) {
                [$relation, $column] = explode('.', $field, 2);
                $relationColumns[$relation][] = $column;
            } else {
                $ownColumns[] = $field;
            }
        }

        $query->where(function (Builder $group) use ($term, $ownColumns, $relationColumns) {
            foreach ($ownColumns as $column) {
                $group->orWhere($column, 'like', $term);
            }

            foreach ($relationColumns as $relation => $columns) {
                $group->orWhereHas($relation, function (Builder $related) use ($columns, $term) {
                    $related->where(function (Builder $inner) use ($columns, $term) {
                        foreach ($columns as $column) {
                            $inner->orWhere($column, 'like', $term);
                        }
                    });
                });
            }
        });
    }

    /**
     * Columns a list may be sorted by: the model's $sortable list when it has one,
     * otherwise its fillable columns plus the key and timestamps.
     */
    protected function isSortableColumn(string $column): bool
    {
        $allowed = property_exists($this, 'sortable') && is_array($this->sortable)
            ? $this->sortable
            : [...$this->getFillable(), $this->getKeyName(), 'created_at', 'updated_at'];

        return in_array($column, $allowed, true);
    }
}
