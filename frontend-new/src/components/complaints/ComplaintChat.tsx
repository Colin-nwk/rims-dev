import React, { memo, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ShieldAlert,
  CheckCircle,
  Send,
  Loader2,
  MessageSquare,
  Trash2,
  PanelLeftOpen,
  RefreshCw,
  WifiOff,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type Complaint,
  type ComplaintMessage,
  getComplaintStatusColor,
  getComplaintCategoryColor,
} from "@/lib/api/complaints";

const MAX_MESSAGE_LENGTH = 5000;
/** Show the character counter once the message gets close to the limit. */
const COUNTER_THRESHOLD = 4500;
/** How close to the bottom the reader must be for new messages to scroll into view. */
const NEAR_BOTTOM_PX = 80;

const messageTimeFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

interface ComplaintChatProps {
  complaint: Complaint | null;
  onBack: () => void;
  /** Resolves to true when the message was sent; the draft is kept otherwise. */
  onSendMessage: (content: string, isInternal: boolean) => Promise<boolean>;
  onEscalate: () => void;
  onResolve: () => void;
  onDelete: () => void;
  isSending?: boolean;
  isUpdating?: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  /** May write notes that the person who filed the ticket cannot see. */
  canWriteInternalNotes?: boolean;
  /** The thread is still loading (only the ticket's header is known). */
  isLoadingMessages?: boolean;
  isListCollapsed?: boolean;
  onToggleList?: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  /** Checking for new messages keeps failing. */
  isReconnecting?: boolean;
}

export const ComplaintChat: React.FC<ComplaintChatProps> = ({
  complaint,
  onBack,
  onSendMessage,
  onEscalate,
  onResolve,
  onDelete,
  isSending = false,
  isUpdating = false,
  canManage = false,
  canDelete = false,
  canWriteInternalNotes = false,
  isLoadingMessages = false,
  isListCollapsed = false,
  onToggleList,
  onRefresh,
  isRefreshing = false,
  isReconnecting = false,
}) => {
  const [messageText, setMessageText] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  const messages = complaint?.messages;
  const lastMessage = messages && messages.length > 0 ? messages[messages.length - 1] : null;
  const lastMessageId = lastMessage?.id;
  const lastMessageIsOwn = lastMessage?.is_own ?? false;

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    stickToBottomRef.current = true;
    setHasNewBelow(false);
  };

  // A new message scrolls into view only when the reader is already at the bottom (or wrote it).
  // Otherwise they keep their place and get a "new messages" button instead of being yanked down.
  useEffect(() => {
    if (!lastMessageId) return;

    const el = scrollRef.current;
    if (el && (lastMessageIsOwn || stickToBottomRef.current)) {
      el.scrollTop = el.scrollHeight;
      stickToBottomRef.current = true;
      return;
    }

    const frame = window.requestAnimationFrame(() => setHasNewBelow(true));
    return () => window.cancelAnimationFrame(frame);
  }, [lastMessageId, lastMessageIsOwn]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) setHasNewBelow(false);
  };

  const trimmedText = messageText.trim();
  const isTooLong = messageText.length > MAX_MESSAGE_LENGTH;
  const canSend = trimmedText.length > 0 && !isTooLong && !isSending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;

    // The draft is cleared only after the message was sent, so a failed send loses nothing.
    const sent = await onSendMessage(trimmedText, isInternal && canWriteInternalNotes);
    if (sent) {
      setMessageText("");
      setIsInternal(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit(e);
    }
  };

  // Empty state when no complaint selected
  if (!complaint) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50/50 text-slate-400">
        <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mb-4 shadow-sm border border-slate-100">
          <MessageSquare className="w-8 h-8 text-slate-300" />
        </div>
        <h3 className="text-lg font-medium text-slate-700 mb-2">
          Select a Ticket
        </h3>
        <p className="max-w-xs text-center text-sm mb-2">
          Choose a ticket from the list to view the conversation or send a
          reply.
        </p>
        {/* Show List Button - visible when list is collapsed */}
        {isListCollapsed && onToggleList && (
          <Button variant="primary" size="sm" onClick={onToggleList}>
            <span className="text-xs font-medium">Show List</span>
          </Button>
        )}
      </div>
    );
  }

  const isResolved = complaint.status === "resolved";
  const isEscalated = complaint.status === "escalated";
  const isBusy = isUpdating;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sticky top-0 z-10">
        <div className="flex items-center gap-3 min-w-0 flex-1 basis-60">
          <Button
            variant="ghost"
            size="sm"
            className="md:hidden -ml-2 px-2 text-slate-500"
            onClick={onBack}
            aria-label="Back to tickets"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>

          {/* Show List Button - visible when list is collapsed */}
          {isListCollapsed && onToggleList && (
            <Button
              variant="outline"
              size="sm"
              className="hidden md:flex items-center gap-1.5 border-ncos-green-500 text-ncos-green-700 hover:bg-ncos-green-50"
              onClick={onToggleList}
            >
              <PanelLeftOpen className="w-4 h-4" />
              <span className="text-xs font-medium">Show List</span>
            </Button>
          )}

          {/* Refresh Button */}
          {onRefresh && (
            <Button
              variant="outline"
              size="sm"
              className="flex items-center gap-1.5 border-ncos-green-500 text-ncos-green-700 hover:bg-ncos-green-50"
              onClick={onRefresh}
              disabled={isRefreshing}
              title="Refresh messages"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline text-xs font-medium">Refresh</span>
            </Button>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3
                className="font-semibold text-slate-900 truncate max-w-50 sm:max-w-xs"
                title={complaint.subject}
              >
                {complaint.subject}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium ${getComplaintStatusColor(
                  complaint.status,
                )}`}
              >
                {complaint.status === "in-progress"
                  ? "In Progress"
                  : complaint.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 hidden sm:block">
              <span
                className={`px-1.5 py-0.5 rounded ${getComplaintCategoryColor(complaint.category)}`}
              >
                {complaint.category}
              </span>
              <span className="mx-2">•</span>
              {complaint.created_by_name}
              <span className="mx-2">•</span>#{complaint.id}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {canManage && !isResolved && (
            <>
              {!isEscalated && (
                <Button
                  size="sm"
                  variant="outline"
                  className="hidden sm:flex text-orange-600 border-orange-200 hover:bg-orange-50"
                  onClick={onEscalate}
                  disabled={isBusy}
                >
                  <ShieldAlert className="w-4 h-4 sm:mr-1" />
                  <span className="hidden sm:inline">Escalate</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                onClick={onResolve}
                disabled={isBusy}
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 sm:mr-1" />
                    <span className="hidden sm:inline">Resolve</span>
                  </>
                )}
              </Button>
            </>
          )}

          {/* Delete is allowed only with the delete permission (the server enforces the same) */}
          {canDelete && (
            <Button
              size="sm"
              variant="ghost"
              className="text-red-500 hover:text-red-600 hover:bg-red-50"
              onClick={onDelete}
              disabled={isBusy}
              aria-label="Delete ticket"
              title="Delete ticket"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {isReconnecting && (
        <div
          role="status"
          className="flex items-center gap-2 px-4 py-1.5 text-xs text-amber-800 bg-amber-50 border-b border-amber-200"
        >
          <WifiOff className="w-3.5 h-3.5" />
          Reconnecting… new messages may be delayed.
        </div>
      )}

      {/* Messages */}
      <div className="relative flex-1 min-h-0">
        <div
          className="h-full overflow-y-auto p-4 space-y-4 bg-slate-50/30"
          ref={scrollRef}
          onScroll={handleScroll}
          aria-live="polite"
        >
          {isLoadingMessages ? (
            <MessagesSkeleton />
          ) : complaint.messages.length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <p className="text-sm">
                No messages yet. Start the conversation below.
              </p>
            </div>
          ) : (
            complaint.messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))
          )}
        </div>

        {hasNewBelow && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white -translate-x-1/2 rounded-full shadow-lg bottom-3 left-1/2 bg-ncos-green-600 hover:bg-ncos-green-700"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            New messages
          </button>
        )}
      </div>

      {/* Input Area */}
      <div className="p-4 bg-white border-t border-slate-200">
        <form onSubmit={handleSubmit} className="flex gap-3 items-center">
          <div className="flex flex-1 flex-col gap-1.5">
            <textarea
              aria-label="Type your message"
              placeholder={
                isInternal ? "Write an internal note…" : "Type your message..."
              }
              className={`w-full min-h-15 max-h-30 resize-y rounded-lg border bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:border-transparent transition-all ${
                isInternal
                  ? "border-amber-300 bg-amber-50/40 focus:ring-amber-400"
                  : "border-slate-300 focus:ring-ncos-green-500"
              }`}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSending}
            />
            {(canWriteInternalNotes || messageText.length >= COUNTER_THRESHOLD) && (
              <div className="flex items-center justify-between gap-3 text-xs">
                {canWriteInternalNotes ? (
                  <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isInternal}
                      onChange={(e) => setIsInternal(e.target.checked)}
                      disabled={isSending}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-400"
                    />
                    <Lock className="w-3 h-3" />
                    Internal note (the person who filed it can't see this)
                  </label>
                ) : (
                  <span />
                )}
                {messageText.length >= COUNTER_THRESHOLD && (
                  <span className={isTooLong ? "text-red-600 font-medium" : "text-slate-500"}>
                    {messageText.length}/{MAX_MESSAGE_LENGTH}
                  </span>
                )}
              </div>
            )}
          </div>
          <Button
            type="submit"
            className="h-15 px-5"
            disabled={!canSend}
            aria-label="Send message"
          >
            {isSending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
};

const MessagesSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-label="Loading conversation">
    <div className="h-20 w-2/3 rounded-2xl bg-slate-200/70" />
    <div className="h-14 w-1/2 ml-auto rounded-2xl bg-slate-200/70" />
    <div className="h-24 w-3/5 rounded-2xl bg-slate-200/70" />
  </div>
);

// Message Bubble Component
interface MessageBubbleProps {
  message: ComplaintMessage;
}

const formatTime = (timestamp: string): string => {
  const date = new Date(timestamp);
  // Not a date (might be pre-formatted): show as it is
  return Number.isNaN(date.getTime()) ? timestamp : messageTimeFormat.format(date);
};

const MessageBubble = memo(function MessageBubble({ message }: MessageBubbleProps) {
  const isOwn = message.is_own;

  // System messages (status changes, escalations)
  if (message.is_system) {
    return (
      <div className="flex justify-center my-4">
        <span className="text-[10px] sm:text-xs font-semibold text-slate-500 bg-slate-100 px-4 py-1.5 rounded-full uppercase tracking-wider text-center">
          {message.content.replace(/\*\*\*/g, "").trim()}
        </span>
      </div>
    );
  }

  return (
    <div className={`flex ${isOwn ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 shadow-sm ${
          message.is_internal
            ? "bg-amber-50 text-amber-950 border border-amber-200 rounded-bl-md"
            : isOwn
              ? "bg-ncos-green-600 text-white rounded-br-md"
              : "bg-white text-slate-800 border border-slate-100 rounded-bl-md"
        }`}
      >
        {/* Sender Info */}
        <div
          className={`flex items-baseline justify-between gap-4 mb-1.5 pb-1.5 border-b ${
            message.is_internal
              ? "border-amber-200"
              : isOwn
                ? "border-white/20"
                : "border-slate-100"
          }`}
        >
          <span
            className={`text-xs font-semibold ${
              message.is_internal
                ? "text-amber-900"
                : isOwn
                  ? "text-ncos-green-100"
                  : "text-slate-900"
            }`}
          >
            {message.sender_name}
            <span
              className={`ml-1.5 font-normal text-[10px] uppercase ${
                message.is_internal
                  ? "text-amber-700"
                  : isOwn
                    ? "text-ncos-green-200"
                    : "text-slate-400"
              }`}
            >
              ({message.sender_role})
            </span>
            {message.is_internal && (
              <span className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-[10px] uppercase text-amber-700">
                <Lock className="w-2.5 h-2.5" />
                Internal note
              </span>
            )}
          </span>
          <span
            className={`text-[10px] ${
              message.is_internal
                ? "text-amber-700"
                : isOwn
                  ? "text-ncos-green-200"
                  : "text-slate-400"
            }`}
          >
            {formatTime(message.timestamp)}
          </span>
        </div>

        {/* Message Content (escaped by the server when it was saved) */}
        <div
          className="text-sm leading-relaxed prose prose-sm max-w-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_strong]:font-semibold"
          dangerouslySetInnerHTML={{ __html: message.content }}
        />
      </div>
    </div>
  );
});
