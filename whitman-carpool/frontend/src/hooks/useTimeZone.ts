import { useAuth } from '../context/AuthContext';
import { userTimeZone } from '../utils/timezone';

/** The zone times are shown in: the member's confirmed zone, else this device's. */
export function useTimeZone(): string {
  const { user } = useAuth();
  return userTimeZone(user);
}
