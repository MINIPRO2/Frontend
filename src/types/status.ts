export interface FirestoreStatusData {
  id: string;
  appName: string;
  message: string;
  accessibilityTarget: string;
  activeRoomsCount: number;
  updatedAt: string;
}

export interface FirestoreStatusResponse {
  ok: boolean;
  source?: string;
  data?: FirestoreStatusData;
  error?: string;
}
