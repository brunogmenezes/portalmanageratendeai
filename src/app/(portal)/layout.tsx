import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { PortalShell } from '@/components/PortalShell';

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }

  return <PortalShell user={user}>{children}</PortalShell>;
}
