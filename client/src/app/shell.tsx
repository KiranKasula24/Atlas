import { useMutation } from '@tanstack/react-query';
import type { CSSProperties } from 'react';
import {
  ChevronUp,
  Compass,
  FolderClosed,
  LayoutDashboard,
  LogOut,
  Route,
} from 'lucide-react';
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
  useOutletContext,
} from 'react-router';
import { toast } from 'sonner';
import { Brand } from '@/components/shared/brand';
import { ErrorPanel, LoadingState } from '@/components/shared/states';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { api, objectId, repoPath, type User } from '@/lib/api';
import { changeSession, useRepository, useSession } from '@/lib/queries';

const tabs = [
  { path: 'overview', name: 'Overview', icon: LayoutDashboard },
  { path: 'explore', name: 'Explore', icon: Compass },
  { path: 'impact', name: 'Impact', icon: Route },
];

export function useUser() {
  return useOutletContext<User>();
}

function Workspace({ user }: { user: User }) {
  const match = useMatch('/repositories/:id/*');
  const location = useLocation();
  const repoId = objectId(match?.params.id) ? (match?.params.id ?? null) : null;
  const repo = useRepository(user.id, repoId, false);
  const current = tabs.find(({ path }) =>
    location.pathname.endsWith('/' + path),
  );
  const navigate = useNavigate();
  const sidebar = useSidebar();
  const closeMobile = () => sidebar.setOpenMobile(false);
  const logout = useMutation({
    mutationFn: () =>
      api<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }),
    meta: { private: true },
    onSuccess: async () => {
      await changeSession(null);
      toast.dismiss();
      navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(error.message),
  });
  const initials = user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase();
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Sidebar collapsible="icon" variant="sidebar">
        <SidebarHeader className="shell-logo">
          <Link
            to="/repositories"
            onClick={closeMobile}
            aria-label="Atlas repositories"
          >
            <Brand />
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Repositories"
                  isActive={!repoId}
                >
                  <NavLink end to="/repositories" onClick={closeMobile}>
                    <FolderClosed />
                    <span>Repositories</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
          {repoId && (
            <SidebarGroup className="repo-nav">
              <SidebarGroupLabel title={repo.data?.name}>
                {repo.data?.name ?? 'Repository'}
              </SidebarGroupLabel>
              <SidebarMenu>
                {tabs.map(({ path, name, icon: Icon }) => (
                  <SidebarMenuItem key={path}>
                    <SidebarMenuButton
                      asChild
                      tooltip={name}
                      isActive={current?.path === path}
                    >
                      <NavLink
                        to={repoPath(repoId, '/' + path)}
                        onClick={closeMobile}
                      >
                        <Icon />
                        <span>{name}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          )}
        </SidebarContent>
        <SidebarFooter className="account-footer">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    aria-label={`Account menu for ${user.displayName}`}
                  >
                    <span className="account-avatar">{initials}</span>
                    <span className="truncate font-semibold">
                      {user.displayName}
                    </span>
                    <ChevronUp className="ml-auto" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side={sidebar.isMobile ? 'top' : 'right'}
                  align="end"
                >
                  <DropdownMenuItem
                    disabled={logout.isPending}
                    onSelect={() => logout.mutate()}
                  >
                    <LogOut />
                    {logout.isPending ? 'Signing out…' : 'Sign out'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0 bg-background">
        <header className="shell-header">
          <SidebarTrigger aria-label="Toggle navigation" />
          <span className="header-divider" />
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              {repoId ? (
                <>
                  <BreadcrumbItem>
                    <BreadcrumbLink asChild>
                      <Link to="/repositories">Repositories</Link>
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="hidden min-w-0 sm:flex">
                    <BreadcrumbLink asChild>
                      <Link
                        title={repo.data?.name}
                        className="max-w-64 truncate"
                        to={repoPath(repoId, '/overview')}
                      >
                        {repo.data?.name ?? 'Repository'}
                      </Link>
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden sm:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage>
                      {current?.name ?? 'Overview'}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </>
              ) : (
                <BreadcrumbItem>
                  <BreadcrumbPage>Repositories</BreadcrumbPage>
                </BreadcrumbItem>
              )}
            </BreadcrumbList>
          </Breadcrumb>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className={
            current?.path === 'explore'
              ? 'workspace explorer-workspace'
              : 'workspace'
          }
        >
          <Outlet context={user} />
        </main>
      </SidebarInset>
    </>
  );
}

export function Shell() {
  const session = useSession();
  if (session.isPending)
    return (
      <main className="standalone-message">
        <LoadingState label="Checking session" />
      </main>
    );
  if (session.isError)
    return (
      <main className="standalone-message">
        <ErrorPanel
          error={session.error}
          retry={() => void session.refetch()}
        />
      </main>
    );
  if (!session.data) return <Navigate to="/login" replace />;
  return (
    <SidebarProvider style={{ '--sidebar-width': '14rem' } as CSSProperties}>
      <Workspace key={session.data.id} user={session.data} />
    </SidebarProvider>
  );
}
