// Complaints API exports
export {
  complaintsService,
  complaintsQueryKeys,
  getLastMessageId,
  useComplaints,
  useComplaint,
  useComplaintUpdates,
  useHelpDeskUnread,
  usePrefetchComplaint,
  useCreateComplaint,
  useUpdateStatus,
  useAddMessage,
  useMarkComplaintRead,
  useDeleteComplaint,
} from "./complaintsService";

export type { ComplaintListData } from "./complaintsService";

export type {
  Complaint,
  ComplaintSummary,
  ComplaintMessage,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintStatusCounts,
  ComplaintUpdates,
  AddMessageResult,
  UpdateStatusResult,
  CreateComplaintDTO,
  UpdateStatusDTO,
  AddMessageDTO,
  ComplaintFilters,
} from "./types";

export {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  getComplaintPriorityColor,
  getComplaintStatusColor,
  getComplaintCategoryColor,
  formatRelativeTime,
} from "./types";

export {
  createComplaintSchema,
  updateStatusSchema,
  addMessageSchema,
} from "./schemas";

export type {
  CreateComplaintFormData,
  UpdateStatusFormData,
  AddMessageFormData,
} from "./schemas";

// Public complaint exports
export {
  RELATED_TO_OPTIONS,
  PUBLIC_COMPLAINT_MESSAGE_MAX,
  publicComplaintSchema,
  useSubmitPublicComplaint,
} from "./publicComplaintService";

export type {
  RelatedToOption,
  PublicComplaintFormData,
  PublicComplaintFormSchema,
} from "./publicComplaintService";
