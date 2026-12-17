/** Loading/error state for a request's details while they are fetched for the detail or approve view. */
export interface DetailsState {
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

export const isDetailsPending = (state?: DetailsState): boolean =>
  !!state && (state.isLoading || !!state.error);
