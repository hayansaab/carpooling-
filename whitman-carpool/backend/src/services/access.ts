export function accountAllowed(user: { email: string; externalAccessAllowed: boolean; disabledAt: Date | null }): boolean {
  return !user.disabledAt && (user.email.toLowerCase().endsWith('@whitman.edu') || user.externalAccessAllowed);
}
