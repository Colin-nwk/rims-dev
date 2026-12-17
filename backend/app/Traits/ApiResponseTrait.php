<?php

namespace App\Traits;

use Illuminate\Http\JsonResponse;

trait ApiResponseTrait
{
    /**
     * Success Response
     *
     * @param  mixed  $data
     */
    protected function successResponse($data, ?string $message = null, int $code = 200): JsonResponse
    {
        return response()->json([
            'status' => 'Success',
            'message' => $message,
            'data' => $data,
        ], $code);
    }

    /**
     * Error Response
     *
     * @param  mixed|null  $data
     */
    protected function errorResponse(string $message, int $code = 400, $data = null): JsonResponse
    {
        return response()->json([
            'status' => 'Error',
            'message' => $message,
            'data' => $data,
        ], $code);
    }

    /**
     * Error response for a caught exception.
     *
     * Messages the application throws on purpose (a plain \Exception, \DomainException or
     * \InvalidArgumentException, e.g. "Request is not pending.") are shown as they are.
     * Anything else (database, filesystem, PHP errors) is logged and replaced with
     * $fallback so internal details never reach the user.
     */
    protected function exceptionResponse(\Throwable $exception, string $fallback, int $code = 400): JsonResponse
    {
        // Validation failures keep Laravel's 422 response with field errors
        if ($exception instanceof \Illuminate\Validation\ValidationException) {
            throw $exception;
        }

        [$message, $status] = $this->exceptionMessage($exception, $fallback, $code);

        return $this->errorResponse($message, $status);
    }

    /**
     * The user-safe message and HTTP status for a caught exception (same rules as exceptionResponse).
     *
     * @return array{0: string, 1: int}
     */
    protected function exceptionMessage(\Throwable $exception, string $fallback, int $code = 400): array
    {
        if ($exception instanceof \Illuminate\Database\Eloquent\ModelNotFoundException) {
            return ['The record could not be found. It may have been removed.', 404];
        }

        if ($exception instanceof \Illuminate\Validation\ValidationException) {
            return [$exception->validator->errors()->first() ?: $exception->getMessage(), 422];
        }

        $isIntentional = get_class($exception) === \Exception::class
            || $exception instanceof \DomainException
            || $exception instanceof \InvalidArgumentException;

        if ($isIntentional) {
            return [$exception->getMessage(), $code];
        }

        report($exception);

        return [$fallback, 500];
    }

    /**
     * Collection Response (Pagination)
     *
     * @param  mixed  $collection
     */
    protected function collectionResponse($collection, ?string $message = null, int $code = 200): JsonResponse
    {
        return response()->json([
            'status' => 'Success',
            'message' => $message,
            'data' => $collection,
        ], $code);
    }
}
