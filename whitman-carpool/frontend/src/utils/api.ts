import type { SiteFeatures, FeatureKey } from '../context/SiteSettingsContext';
import type { AdminMember } from '../components/admin/MembersSection';
import type { AssistantTurn, ChatMessage, ConversationDetail, ConversationSubject, ConversationSummary, CreateRideForm, Feedback, FeedbackKind, FeedbackStatus, HousingFilters, Inquiry, Item, ItemForm, Listing, ListingForm, LostFoundFilters, LostFoundForm, LostFoundPost, MarketplaceFilters, Notification, Offer, Report, ReportStatus, RideOffer } from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

interface RequestOptions extends RequestInit {
  params?: Record<string, string | undefined>;
}

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
    }
  }

  getToken(): string | null {
    if (!this.token) {
      this.token = localStorage.getItem('token');
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestOptions = {}
  ): Promise<T> {
    const { params, ...fetchOptions } = options;

    let url = `${API_BASE}${endpoint}`;

    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) {
          searchParams.append(key, value);
        }
      });
      const queryString = searchParams.toString();
      if (queryString) {
        url += `?${queryString}`;
      }
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...fetchOptions.headers,
    };

    const token = this.getToken();
    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...fetchOptions,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(error.error || error.message || 'Request failed');
    }

    return response.json();
  }

  // Auth
  async register(data: { email: string; password: string; name: string }) {
    return this.request<any>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async login(data: { email: string; password: string }) {
    return this.request<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async verifyEmail(data: { email: string; code: string }) {
    return this.request<{ token: string; user: any }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async forgotPassword(data: { email: string }) {
    return this.request<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async resetPassword(data: { email: string; code: string; password: string }) {
    return this.request<{ token: string; user: any }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMe() {
    return this.request<{ user: any }>('/auth/me');
  }

  // Rides
  async getRides(filters?: {
    origin?: string;
    destination?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    return this.request<{ rides: any[] }>('/rides', {
      params: filters as Record<string, string | undefined>,
    });
  }

  async getRide(id: string) {
    return this.request<{ ride: any }>(`/rides/${id}`);
  }

  async createRide(data: CreateRideForm) {
    return this.request<{ ride: any }>('/rides', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async claimSeat(
    rideId: string,
    segment: { pickupStopId?: string | null; dropoffStopId?: string | null } = {},
    seatsRequested: number = 1
  ) {
    return this.request<{ participant: any }>(`/rides/${rideId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ seatsRequested, ...segment }),
    });
  }

  async updateClaim(rideId: string, claimId: string, status: 'CONFIRMED' | 'REJECTED') {
    return this.request(`/rides/${rideId}/claims/${claimId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  // `reason` is required when an admin removes someone else's post
  async cancelRide(id: string, reason?: string) {
    return this.request(`/rides/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
  }

  async cancelSeatClaim(rideId: string) {
    return this.request<{ message: string; requestReopened?: boolean }>(`/rides/${rideId}/claims`, { method: 'DELETE' });
  }

  // Ride Requests
  async getRideRequests(filters?: { destination?: string; dateFrom?: string; dateTo?: string }) {
    return this.request<{ requests: any[] }>('/ride-requests', {
      params: filters as Record<string, string | undefined>,
    });
  }

  async createRideRequest(data: any) {
    return this.request<{ request: any }>('/ride-requests', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async offerRide(requestId: string, rideId: string) {
    return this.request(`/ride-requests/${requestId}/offer`, {
      method: 'POST',
      body: JSON.stringify({ rideId }),
    });
  }

  async acceptRideOffer(requestId: string, offerId: string) {
    return this.request(`/ride-requests/${requestId}/offers/${offerId}/accept`, { method: 'POST' });
  }

  async declineRideOffer(requestId: string, offerId: string) {
    return this.request(`/ride-requests/${requestId}/offers/${offerId}/decline`, { method: 'POST' });
  }

  async withdrawRideOffer(requestId: string, offerId: string) {
    return this.request(`/ride-requests/${requestId}/offers/${offerId}`, { method: 'DELETE' });
  }

  async reopenRideRequest(requestId: string) {
    return this.request(`/ride-requests/${requestId}/reopen`, { method: 'POST' });
  }

  async cancelRideRequest(id: string, reason?: string) {
    return this.request(`/ride-requests/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
  }

  // Users
  async getMyRides() {
    return this.request<{ driving: any[]; riding: any[]; requests: any[]; offersMade: RideOffer[] }>('/users/me/rides');
  }

  // Inbox
  async getConversations() {
    return this.request<{ conversations: ConversationSummary[] }>('/conversations');
  }

  async getUnreadMessageCount() {
    return this.request<{ unreadCount: number }>('/conversations/unread-count');
  }

  async startConversation(subjectType: ConversationSubject, subjectId: string) {
    return this.request<{ conversation: { id: string } }>('/conversations', {
      method: 'POST',
      body: JSON.stringify({ subjectType, subjectId }),
    });
  }

  async getConversation(id: string) {
    return this.request<{ conversation: ConversationDetail; messages: ChatMessage[] }>(`/conversations/${id}`);
  }

  async sendMessage(id: string, body: string) {
    return this.request<{ message: ChatMessage }>(`/conversations/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  }

  // Notifications
  async getNotifications() {
    return this.request<{ notifications: Notification[]; unreadCount: number }>('/notifications');
  }

  async getUnreadCount() {
    return this.request<{ unreadCount: number }>('/notifications/unread-count');
  }

  async markNotificationRead(id: string) {
    return this.request(`/notifications/${id}/read`, { method: 'POST' });
  }

  async markAllNotificationsRead() {
    return this.request('/notifications/read-all', { method: 'POST' });
  }

  async updateProfile(data: any) {
    return this.request<{ user: any }>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async uploadAvatar(photo: Blob) {
    return this.request<{ user: { avatarUrl: string } }>('/users/me/avatar', {
      method: 'PUT',
      headers: { 'Content-Type': photo.type },
      body: photo,
    });
  }

  async getUser(id: string) {
    return this.request<{ user: any }>(`/users/${id}`);
  }

  // Housing
  async getListings(filters?: HousingFilters) {
    return this.request<{ listings: Listing[] }>('/housing', {
      params: filters as Record<string, string | undefined>,
    });
  }

  async getListing(id: string) {
    return this.request<{ listing: Listing }>(`/housing/${id}`);
  }

  async createListing(data: ListingForm) {
    return this.request<{ listing: Listing }>('/housing', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateListing(id: string, data: Partial<ListingForm> & { status?: 'ACTIVE' | 'FILLED' }) {
    return this.request<{ listing: Listing }>(`/housing/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async removeListing(id: string, reason?: string) {
    return this.request(`/housing/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
  }

  async uploadListingPhoto(photo: Blob) {
    return this.request<{ url: string }>('/housing/photos', {
      method: 'PUT',
      headers: { 'Content-Type': photo.type },
      body: photo,
    });
  }

  async getMyHousing() {
    return this.request<{ listings: Listing[]; inquiries: Inquiry[] }>('/housing/mine');
  }

  async sendInquiry(listingId: string, message: string) {
    return this.request<{ inquiry: Inquiry }>(`/housing/${listingId}/inquiries`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  async respondToInquiry(listingId: string, inquiryId: string, status: 'ACCEPTED' | 'DECLINED') {
    return this.request(`/housing/${listingId}/inquiries/${inquiryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async withdrawInquiry(listingId: string) {
    return this.request(`/housing/${listingId}/inquiries`, { method: 'DELETE' });
  }

  // Marketplace
  async getItems(filters?: MarketplaceFilters) {
    return this.request<{ items: Item[] }>('/marketplace', {
      params: filters as Record<string, string | undefined>,
    });
  }

  async getItem(id: string) {
    return this.request<{ item: Item }>(`/marketplace/${id}`);
  }

  async createItem(data: ItemForm) {
    return this.request<{ item: Item }>('/marketplace', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateItem(
    id: string,
    data: Partial<ItemForm> & { status?: 'ACTIVE' | 'RESERVED' | 'SOLD'; renew?: true }
  ) {
    return this.request<{ item: Item }>(`/marketplace/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async removeItem(id: string, reason?: string) {
    return this.request(`/marketplace/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
  }

  async uploadItemPhoto(photo: Blob) {
    return this.request<{ url: string }>('/marketplace/photos', {
      method: 'PUT',
      headers: { 'Content-Type': photo.type },
      body: photo,
    });
  }

  async getMyMarketplace() {
    return this.request<{ items: Item[]; offers: Offer[] }>('/marketplace/mine');
  }

  async sendOffer(itemId: string, data: { message: string; offeredPrice: number | null }) {
    return this.request<{ offer: Offer }>(`/marketplace/${itemId}/offers`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async respondToOffer(itemId: string, offerId: string, status: 'ACCEPTED' | 'DECLINED') {
    return this.request(`/marketplace/${itemId}/offers/${offerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async withdrawOffer(itemId: string) {
    return this.request(`/marketplace/${itemId}/offers`, { method: 'DELETE' });
  }

  // Lost & found
  async getLostFoundPosts(filters?: LostFoundFilters) {
    return this.request<{ posts: LostFoundPost[] }>('/lost-found', {
      params: filters as Record<string, string | undefined>,
    });
  }

  async getLostFoundPost(id: string) {
    return this.request<{ post: LostFoundPost }>(`/lost-found/${id}`);
  }

  async createLostFoundPost(data: LostFoundForm) {
    return this.request<{ post: LostFoundPost }>('/lost-found', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateLostFoundPost(id: string, data: Partial<LostFoundForm> & { status?: 'ACTIVE' | 'RESOLVED'; renew?: true }) {
    return this.request<{ post: LostFoundPost }>(`/lost-found/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async removeLostFoundPost(id: string, reason?: string) {
    return this.request(`/lost-found/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
  }

  async uploadLostFoundPhoto(photo: Blob) {
    return this.request<{ url: string }>('/lost-found/photos', {
      method: 'PUT',
      headers: { 'Content-Type': photo.type },
      body: photo,
    });
  }

  async getMyLostFound() {
    return this.request<{ posts: LostFoundPost[] }>('/lost-found/mine');
  }

  // Reports
  async submitReport(data: {
    reportedUserId?: string;
    reportedRideId?: string;
    reportedListingId?: string;
    reportedItemId?: string;
    reportedPostId?: string;
    reportedRequestId?: string;
    reason: string;
    description?: string;
  }) {
    return this.request('/reports', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Duck assistant
  async askAssistant(messages: AssistantTurn[], page: { path: string; title?: string }) {
    return this.request<{ reply: string; source: 'ai' | 'faq'; feedbackSent: boolean }>('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ messages, page }),
    });
  }

  async sendFeedback(data: { kind: FeedbackKind; message: string; page?: string }) {
    return this.request<{ message: string }>('/assistant/feedback', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  getSiteSettings() { return this.request<{ features: SiteFeatures; blockedFeatures?: FeatureKey[] }>('/settings'); }

  updateSiteSetting(key: FeatureKey, enabled: boolean) {
    return this.request<{ features: SiteFeatures }>('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key, enabled }) });
  }

  getAdminMembers(search: string, page: number) {
    return this.request<{ users: AdminMember[]; total: number; page: number; pageSize: number }>('/admin/users', { params: { search, page: String(page) } });
  }

  addMember(data: { name: string; email: string }) {
    return this.request<{ user: { id: string; name: string; email: string }; invitationSent: boolean }>('/admin/users', { method: 'POST', body: JSON.stringify(data) });
  }

  updateMember(id: string, data: { disabled: boolean; reason?: string }) {
    return this.request<{ message: string }>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  // Sections in neither list are left as they are
  updateMemberAccess(userIds: string[], allow: FeatureKey[], block: FeatureKey[]) {
    return this.request<{ updated: number; unchanged: number; skippedAdmins: number; notFound: number }>('/admin/users/access', {
      method: 'PATCH',
      body: JSON.stringify({ userIds, allow, block }),
    });
  }

  resendMemberInvite(id: string) {
    return this.request<{ message: string }>(`/admin/users/${id}/invite`, { method: 'POST' });
  }

  // Admin
  async getFeedback() {
    return this.request<{ feedback: Feedback[] }>('/admin/feedback');
  }

  async updateFeedback(id: string, status: FeedbackStatus) {
    return this.request<{ feedback: Feedback }>(`/admin/feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async getAdminStats() {
    return this.request<any>('/admin/stats');
  }

  async getReports(status?: ReportStatus | 'all') {
    return this.request<{ reports: Report[] }>('/admin/reports', {
      params: { status },
    });
  }

  async updateReport(id: string, status: ReportStatus) {
    return this.request<{ report: Report }>(`/admin/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }
}

export const api = new ApiClient();
