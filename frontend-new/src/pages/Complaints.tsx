import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "react-toastify";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PERMISSIONS as P } from "@/lib/permissions";
import { getErrorMessage, getErrorStatus, getFieldErrors } from "@/lib/api/errors";
import {
  useComplaints,
  useComplaint,
  useComplaintUpdates,
  useCreateComplaint,
  useUpdateStatus,
  useAddMessage,
  useMarkComplaintRead,
  useDeleteComplaint,
  usePrefetchComplaint,
  getLastMessageId,
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintFilters,
  type ComplaintStatus,
  type ComplaintPriority,
  type CreateComplaintFormData,
} from "@/lib/api/complaints";
import {
  ComplaintsList,
  ComplaintChat,
  ConfirmDialog,
  NewComplaintModal,
  type DateFilter,
} from "@/components/complaints";

const PAGE_SIZE = 15;
const DATE_FILTERS: readonly DateFilter[] = ["today", "week", "month"];
const DESKTOP_QUERY = "(min-width: 768px)";
const MIN_LIST_WIDTH = 250;
const MAX_LIST_WIDTH = 600;

const subscribeToDesktop = (onChange: () => void) => {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const getIsDesktop = () => window.matchMedia(DESKTOP_QUERY).matches;

/** Whether the browser tab is in front. Messages are marked read only while it is. */
const subscribeToVisibility = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
};
const getIsTabVisible = () => document.visibilityState === "visible";

const pad = (value: number) => String(value).padStart(2, "0");
const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The server filters by date, so the quick ranges become a from/to day (in the user's time zone). */
function dateRange(filter: DateFilter): Pick<ComplaintFilters, "created_from" | "created_to"> {
  if (filter === "all") return {};
  const now = new Date();
  const today = toIsoDate(now);

  if (filter === "today") return { created_from: today, created_to: today };

  const start = new Date(now);
  if (filter === "week") {
    start.setDate(now.getDate() - now.getDay());
  } else {
    start.setDate(1);
  }
  return { created_from: toIsoDate(start), created_to: today };
}

function pickOne<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.find((option) => option === value) ?? null;
}

const Complaints: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [defaultSubject, setDefaultSubject] = useState("");
  const [defaultCategory, setDefaultCategory] =
    useState<ComplaintCategory>("Other");

  // Filters, page and the open ticket live in the address, so refresh, back and shared links keep the view
  const statusFilter: "all" | ComplaintStatus =
    pickOne(searchParams.get("status"), COMPLAINT_STATUSES) ?? "all";
  const priorityFilter: "all" | ComplaintPriority =
    pickOne(searchParams.get("priority"), COMPLAINT_PRIORITIES) ?? "all";
  const dateFilter: DateFilter = pickOne(searchParams.get("date"), DATE_FILTERS) ?? "all";
  const search = searchParams.get("q") ?? "";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const selectedId = Number(searchParams.get("ticket")) || null;

  const updateParams = useCallback(
    (changes: Record<string, string | null>, replace = true) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          Object.entries(changes).forEach(([key, value]) => {
            if (value === null || value === "") next.delete(key);
            else next.set(key, value);
          });
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );

  // Search as you type: the box edits a draft and the address follows once typing pauses
  const [searchDraft, setSearchDraft] = useState(search);
  const debouncedSearch = useDebouncedValue(searchDraft, 400);
  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed !== search) updateParams({ q: trimmed || null, page: null });
    // Only a changed draft should write to the address
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [confirming, setConfirming] = useState<"escalate" | "delete" | null>(null);
  const [isListCollapsed, setIsListCollapsed] = useState(false);
  const [listWidth, setListWidth] = useState(384); // Default: lg:w-96 = 384px
  const [isResizing, setIsResizing] = useState(false);
  const isDesktop = useSyncExternalStore(subscribeToDesktop, getIsDesktop, () => true);
  const isTabVisible = useSyncExternalStore(subscribeToVisibility, getIsTabVisible, () => true);

  const containerRef = useRef<HTMLDivElement>(null);
  const listPanelRef = useRef<HTMLDivElement>(null);
  const dragWidthRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Build server-side filters
  const serverFilters = useMemo<ComplaintFilters>(
    () => ({
      ...(statusFilter !== "all" && { status: statusFilter }),
      ...(priorityFilter !== "all" && { priority: priorityFilter }),
      ...(search && { search }),
      ...dateRange(dateFilter),
    }),
    [statusFilter, priorityFilter, search, dateFilter],
  );

  // Queries - server-side filtering, counts and pagination
  const listQuery = useComplaints(serverFilters, page, PAGE_SIZE);
  const complaints = listQuery.data?.data ?? [];
  const totalPages = listQuery.data?.last_page ?? 1;
  const totalItems = listQuery.data?.total ?? 0;

  const detailQuery = useComplaint(selectedId ?? 0, !!selectedId);
  const selectedComplaint = detailQuery.data ?? null;
  const isThreadLoading = !!selectedId && (detailQuery.isPending || detailQuery.isPlaceholderData);

  // Once the thread is loaded, ask for new messages every few seconds
  const updatesQuery = useComplaintUpdates(
    selectedId,
    !!selectedId && detailQuery.isSuccess && !detailQuery.isPlaceholderData,
  );
  const updatesStatus = getErrorStatus(updatesQuery.error);
  const detailStatus = getErrorStatus(detailQuery.error);
  const isTicketGone =
    !!selectedId &&
    (updatesStatus === 403 ||
      updatesStatus === 404 ||
      (detailQuery.isError && (detailStatus === 403 || detailStatus === 404)));
  const detailFailed = !!selectedId && detailQuery.isError && !isTicketGone && !selectedComplaint;

  // Mutations
  const createComplaint = useCreateComplaint();
  const updateStatus = useUpdateStatus();
  const addMessage = useAddMessage();
  const markRead = useMarkComplaintRead();
  const deleteComplaint = useDeleteComplaint();
  const prefetchComplaint = usePrefetchComplaint();

  // Permissions: what the buttons show matches what the server allows
  const canManageComplaints = hasPermission(P.COMPLAINT_RESOLVE);
  const canDeleteComplaints = hasPermission(P.COMPLAINT_DELETE);
  const isHelpDeskTeam = hasPermission(P.COMPLAINT_REPLY) || canManageComplaints;
  const canWriteInternalNotes = isHelpDeskTeam && selectedComplaint?.is_mine === false;

  // Reading a ticket: once its newest message is on screen (and the tab is in front), tell the
  // server, which clears the unread dot and the Help Desk badge. New messages that arrive while
  // it stays open are marked the same way.
  const newestMessageId = isThreadLoading ? 0 : getLastMessageId(selectedComplaint);
  const lastMarkedRef = useRef({ ticket: 0, message: 0 });
  const { mutate: sendMarkRead } = markRead;
  useEffect(() => {
    if (!selectedId || !newestMessageId || !isTabVisible || isTicketGone) return;
    const last = lastMarkedRef.current;
    if (last.ticket === selectedId && last.message >= newestMessageId) return;

    const timer = window.setTimeout(() => {
      lastMarkedRef.current = { ticket: selectedId, message: newestMessageId };
      sendMarkRead(
        { id: selectedId, lastMessageId: newestMessageId },
        {
          // Try again on the next change if it did not go through
          onError: () => {
            lastMarkedRef.current = { ticket: 0, message: 0 };
          },
        },
      );
    }, 600);
    return () => window.clearTimeout(timer);
  }, [selectedId, newestMessageId, isTabVisible, isTicketGone, sendMarkRead]);

  // Handlers
  const handleSelectComplaint = (id: number) => {
    // A new history entry, so the phone's back button returns to the list
    updateParams({ ticket: String(id) }, false);
  };

  const handleBack = () => {
    updateParams({ ticket: null });
  };

  const handleFilterChange = (filter: "all" | ComplaintStatus) => {
    updateParams({ status: filter === "all" ? null : filter, page: null });
  };

  const handlePriorityFilterChange = (filter: "all" | ComplaintPriority) => {
    updateParams({ priority: filter === "all" ? null : filter, page: null });
  };

  const handleDateFilterChange = (filter: DateFilter) => {
    updateParams({ date: filter === "all" ? null : filter, page: null });
  };

  const handlePageChange = (newPage: number) => {
    updateParams({ page: newPage > 1 ? String(newPage) : null });
  };

  const handleOpenNewModal = () => {
    setIsNewModalOpen(true);
  };

  const handleCloseNewModal = () => {
    setIsNewModalOpen(false);
    setDefaultSubject("");
    setDefaultCategory("Other");
  };

  // Arriving from a locked profile field: open the new-ticket form with the subject filled in.
  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    setDefaultSubject(searchParams.get("subject") ?? "");
    const category = searchParams.get("category");
    setDefaultCategory(
      COMPLAINT_CATEGORIES.find((c) => c === category) ?? "Other",
    );
    setIsNewModalOpen(true);
    // Remove only what this link added, so filters and the open ticket stay in the address
    updateParams({ new: null, subject: null, category: null });
  }, [searchParams, updateParams]);

  const handleCreateComplaint = async (data: CreateComplaintFormData) => {
    try {
      const newComplaint = await createComplaint.mutateAsync(data);
      toast.success("Ticket created successfully!");
      updateParams({ ticket: String(newComplaint.id) }, false);
    } catch (error) {
      // Problems with a field are shown on the form itself
      if (Object.keys(getFieldErrors(error)).length === 0) {
        toast.error(getErrorMessage(error, "Failed to create ticket"));
      }
      throw error;
    }
  };

  const handleSendMessage = async (
    content: string,
    isInternal: boolean,
  ): Promise<boolean> => {
    if (!selectedId) return false;

    try {
      await addMessage.mutateAsync({
        id: selectedId,
        data: { content, is_internal: isInternal },
      });
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to send message"));
      return false;
    }
  };

  // The server adds the "escalated/resolved by …" note in the same request as the status change
  const changeStatus = async (status: ComplaintStatus, success: string, failure: string) => {
    if (!selectedId) return;

    try {
      await updateStatus.mutateAsync({ id: selectedId, data: { status } });
      toast.success(success);
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    }
  };

  const handleEscalate = async () => {
    await changeStatus("escalated", "Ticket escalated successfully", "Failed to escalate ticket");
    setConfirming(null);
  };

  const handleResolve = () =>
    changeStatus("resolved", "Ticket resolved successfully", "Failed to resolve ticket");

  const handleDelete = async () => {
    if (!selectedId) return;

    try {
      await deleteComplaint.mutateAsync(selectedId);
      updateParams({ ticket: null });
      toast.success("Ticket deleted successfully");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete ticket"));
    } finally {
      setConfirming(null);
    }
  };

  // Toggle collapse handler
  const handleToggleCollapse = () => {
    setIsListCollapsed(!isListCollapsed);
  };

  // Resize handlers: the panel is resized directly while dragging and React is told once, on release
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const container = containerRef.current;
    if (!container) return;

    const newWidth = e.clientX - container.getBoundingClientRect().left;
    dragWidthRef.current = Math.max(MIN_LIST_WIDTH, Math.min(MAX_LIST_WIDTH, newWidth));

    if (animationFrameRef.current === null) {
      animationFrameRef.current = window.requestAnimationFrame(() => {
        animationFrameRef.current = null;
        if (listPanelRef.current && dragWidthRef.current !== null) {
          listPanelRef.current.style.width = `${dragWidthRef.current}px`;
        }
      });
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    if (dragWidthRef.current !== null) setListWidth(dragWidthRef.current);
    dragWidthRef.current = null;
    setIsResizing(false);
  }, []);

  // Add/remove mouse event listeners
  useEffect(() => {
    if (!isResizing) return;

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  // Loading state
  if (!user) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-8rem)]">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  const isBusyChangingTicket = updateStatus.isPending || deleteComplaint.isPending;

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className="h-[calc(100vh-8.5rem)] flex gap-0 relative bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
      >
        {/* Left Panel - Complaints List */}
        <div
          ref={listPanelRef}
          className={`
            border-r border-slate-200 shrink-0 transition-all duration-300
            ${selectedId ? "hidden md:block" : "block"}
            ${isListCollapsed ? "md:w-0 md:min-w-0 md:overflow-hidden" : "w-full md:w-auto"}
          `}
          style={{
            width:
              !isListCollapsed && isDesktop
                ? `${dragWidthRef.current ?? listWidth}px`
                : undefined,
          }}
        >
          <ComplaintsList
            complaints={complaints}
            statusCounts={listQuery.data?.status_counts}
            selectedId={selectedId}
            onSelect={handleSelectComplaint}
            onPreview={prefetchComplaint}
            onNewTicket={handleOpenNewModal}
            statusFilter={statusFilter}
            onFilterChange={handleFilterChange}
            priorityFilter={priorityFilter}
            onPriorityFilterChange={handlePriorityFilterChange}
            dateFilter={dateFilter}
            onDateFilterChange={handleDateFilterChange}
            searchValue={searchDraft}
            onSearchChange={setSearchDraft}
            isLoading={listQuery.isPending}
            isRefreshing={listQuery.isFetching && !listQuery.isPending}
            error={listQuery.error}
            onRetry={() => listQuery.refetch()}
            isCollapsed={isListCollapsed}
            onToggleCollapse={handleToggleCollapse}
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={handlePageChange}
          />
        </div>

        {/* Right Panel - Chat View */}
        <div
          className={`
            flex-1 flex flex-col min-w-0 relative
            ${selectedId ? "flex" : "hidden md:flex"}
          `}
        >
          {/* Resize Handle */}
          {!isListCollapsed && (
            <div
              className="hidden md:block absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-ncos-green-500 transition-colors z-20 group"
              onMouseDown={handleMouseDown}
            >
              <div className="absolute inset-y-0 -left-1 -right-1" />
            </div>
          )}

          {isTicketGone || detailFailed ? (
            <TicketUnavailable
              isGone={isTicketGone}
              error={detailQuery.error}
              isRetrying={detailQuery.isFetching}
              onRetry={() => detailQuery.refetch()}
              onBack={handleBack}
            />
          ) : selectedId && !selectedComplaint ? (
            <div className="flex-1 flex items-center justify-center bg-slate-50/50">
              <div className="text-center">
                <Loader2 className="w-8 h-8 animate-spin text-slate-400 mx-auto mb-2" />
                <p className="text-sm text-slate-500">Loading conversation...</p>
              </div>
            </div>
          ) : (
            <ComplaintChat
              key={selectedId ?? "none"}
              complaint={selectedId ? selectedComplaint : null}
              onBack={handleBack}
              onSendMessage={handleSendMessage}
              onEscalate={() => setConfirming("escalate")}
              onResolve={handleResolve}
              onDelete={() => setConfirming("delete")}
              isSending={addMessage.isPending}
              isUpdating={isBusyChangingTicket}
              canManage={canManageComplaints}
              canDelete={canDeleteComplaints}
              canWriteInternalNotes={canWriteInternalNotes}
              isLoadingMessages={isThreadLoading}
              isListCollapsed={isListCollapsed}
              onToggleList={handleToggleCollapse}
              onRefresh={() => {
                void detailQuery.refetch();
              }}
              isRefreshing={detailQuery.isFetching}
              isReconnecting={updatesQuery.failureCount >= 3}
            />
          )}
        </div>

        {/* New Complaint Modal */}
        <NewComplaintModal
          isOpen={isNewModalOpen}
          onClose={handleCloseNewModal}
          onSubmit={handleCreateComplaint}
          isLoading={createComplaint.isPending}
          defaultSubject={defaultSubject}
          defaultCategory={defaultCategory}
        />

        <ConfirmDialog
          isOpen={confirming === "escalate"}
          title="Escalate this ticket?"
          description="It will be marked as escalated so it gets urgent attention."
          confirmLabel="Escalate"
          isLoading={updateStatus.isPending}
          onConfirm={handleEscalate}
          onClose={() => setConfirming(null)}
        />
        <ConfirmDialog
          isOpen={confirming === "delete"}
          title="Delete this ticket?"
          description="The ticket and its whole conversation will be removed. This cannot be undone."
          confirmLabel="Delete"
          destructive
          isLoading={deleteComplaint.isPending}
          onConfirm={handleDelete}
          onClose={() => setConfirming(null)}
        />
      </div>
    </div>
  );
};

interface TicketUnavailableProps {
  isGone: boolean;
  error: unknown;
  isRetrying: boolean;
  onRetry: () => void;
  onBack: () => void;
}

/** Shown instead of the chat when the ticket was removed, access was lost, or it failed to load. */
const TicketUnavailable: React.FC<TicketUnavailableProps> = ({
  isGone,
  error,
  isRetrying,
  onRetry,
  onBack,
}) => (
  <div
    role="alert"
    className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-50/50"
  >
    <div className="p-3 rounded-full bg-red-50">
      <AlertTriangle className="w-6 h-6 text-red-600" />
    </div>
    <div>
      <p className="font-semibold text-slate-900">
        {isGone ? "This ticket is no longer available" : "We couldn't load this ticket"}
      </p>
      <p className="mt-1 text-sm text-slate-600">
        {isGone
          ? "It may have been deleted, or you no longer have access to it."
          : getErrorMessage(error, "Something went wrong. Please try again.")}
      </p>
    </div>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" onClick={onBack}>
        <ArrowLeft className="w-4 h-4 mr-1.5" />
        Back to tickets
      </Button>
      {!isGone && (
        <Button size="sm" onClick={onRetry} disabled={isRetrying}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${isRetrying ? "animate-spin" : ""}`} />
          Try again
        </Button>
      )}
    </div>
  </div>
);

export default Complaints;
