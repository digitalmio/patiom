import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronsUpDown,
  CreditCard,
  Database,
  Fingerprint,
  LayoutDashboard,
  ListChecks,
  Plus,
  ScrollText,
  Settings,
} from "lucide-react";
import type { ReactNode } from "react";
import type { ProjectDetail, ProjectSummary, SessionUser } from "../server/types";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "./ui/sidebar";

function useCloseMobileSidebar() {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

function ProjectSwitcher({
  projects,
  current,
}: {
  projects: ProjectSummary[];
  current: ProjectDetail;
}) {
  const closeMobile = useCloseMobileSidebar();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Database className="size-4 text-muted-foreground" />
              <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm font-medium">{current.name}</span>
                <span className="truncate font-mono text-[10px] text-muted-foreground">
                  {current.ref}
                </span>
              </div>
              <ChevronsUpDown className="ml-auto size-4 text-muted-foreground group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="bottom" sideOffset={8} className="w-72">
            <DropdownMenuLabel className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Supabase projects
            </DropdownMenuLabel>
            {projects.map((project) => (
              <DropdownMenuItem key={project.ref} asChild>
                {project.registered ? (
                  <Link
                    to="/projects/$ref"
                    params={{ ref: project.ref }}
                    onClick={closeMobile}
                    className="flex items-center gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{project.name}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {project.ref}
                      </p>
                    </div>
                    {project.ref === current.ref ? (
                      <Check className="size-4 text-signal" />
                    ) : null}
                  </Link>
                ) : (
                  <Link
                    to="/onboarding"
                    onClick={closeMobile}
                    className="flex items-center gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{project.name}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {project.ref} · not connected
                      </p>
                    </div>
                  </Link>
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/onboarding" onClick={closeMobile} className="flex items-center gap-2">
                <Plus className="size-4" />
                Connect a project
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function ProjectHeader({ detail }: { detail: ProjectDetail }) {
  const issuerHost = detail.issuer.replace(/^https?:\/\//, "");

  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
            {detail.name}
          </h1>
          <Badge variant={detail.status === "ready" ? "success" : "warning"}>
            {detail.status}
          </Badge>
          <Badge variant="outline">OIDC</Badge>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-mono text-[11px]">{detail.ref}</span>
          <span className="text-border">→</span>
          <span className="font-mono text-[11px]">{issuerHost}</span>
        </div>
      </div>
      <Button variant="outline" asChild>
        <Link to="/projects/$ref/integration" params={{ ref: detail.ref }}>
          <BookOpen />
          Integration
        </Link>
      </Button>
    </div>
  );
}

function ProjectNav({
  detail,
  pathname,
  base,
}: {
  detail: ProjectDetail;
  pathname: string;
  base: string;
}) {
  const closeMobile = useCloseMobileSidebar();

  return (
    <>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === base || pathname === `${base}/`}
                tooltip="Overview"
              >
                <Link to="/projects/$ref" params={{ ref: detail.ref }} onClick={closeMobile}>
                  <LayoutDashboard />
                  <span>Overview</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/clients`}
                tooltip="API clients"
              >
                <Link
                  to="/projects/$ref/clients"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <Fingerprint />
                  <span>API clients</span>
                </Link>
              </SidebarMenuButton>
              <SidebarMenuBadge>{detail.clients.length}</SidebarMenuBadge>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/analytics`}
                tooltip="Analytics"
              >
                <Link
                  to="/projects/$ref/analytics"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <BarChart3 />
                  <span>Analytics</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/logs`}
                tooltip="Logs"
              >
                <Link
                  to="/projects/$ref/logs"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <ScrollText />
                  <span>Logs</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>Project</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/integration`}
                tooltip="Integration"
              >
                <Link
                  to="/projects/$ref/integration"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <BookOpen />
                  <span>Integration</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/settings`}
                tooltip="Settings"
              >
                <Link
                  to="/projects/$ref/settings"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <Settings />
                  <span>Settings</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === `${base}/billing`}
                tooltip="Billing"
              >
                <Link
                  to="/projects/$ref/billing"
                  params={{ ref: detail.ref }}
                  onClick={closeMobile}
                >
                  <CreditCard />
                  <span>Billing</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}

function sectionTitle(pathname: string, base: string) {
  if (pathname === base || pathname === `${base}/`) return "Overview";
  if (pathname === `${base}/clients`) return "API clients";
  if (pathname === `${base}/analytics`) return "Analytics";
  if (pathname === `${base}/logs`) return "Logs";
  if (pathname === `${base}/integration`) return "Integration";
  if (pathname === `${base}/settings`) return "Settings";
  if (pathname === `${base}/billing`) return "Billing";
  return "Project";
}

export function ProjectShell({
  session,
  detail,
  projects,
  children,
}: {
  session: SessionUser;
  detail: ProjectDetail;
  projects: ProjectSummary[];
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const base = `/projects/${detail.ref}`;
  const section = sectionTitle(pathname, base);

  return (
    <SidebarProvider>
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur sm:px-6">
        <SidebarTrigger className="-ml-1 md:hidden" />
        <Link
          to="/"
          aria-label="Patiom home"
          className="flex shrink-0 items-center transition-opacity hover:opacity-70"
          onClick={() => {
            if (window.location.pathname === "/") {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }}
        >
          <Logo className="h-5 w-auto text-foreground" />
        </Link>
        <span className="hidden h-4 w-px bg-border sm:block" />
        <span className="hidden truncate text-sm text-muted-foreground sm:block">{section}</span>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
            <a href="/docs" aria-label="Documentation">
              <BookOpen />
              <span className="hidden sm:inline">Docs</span>
            </a>
          </Button>
          <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
            <Link to="/" aria-label="All projects">
              <ListChecks />
              <span className="hidden sm:inline">Projects</span>
            </Link>
          </Button>
        </div>
      </header>

      <Sidebar collapsible="icon" variant="sidebar" className="!top-14 !h-[calc(100svh-3.5rem)]">
        <SidebarHeader>
          <ProjectSwitcher projects={projects} current={detail} />
        </SidebarHeader>

        <SidebarContent>
          <ProjectNav detail={detail} pathname={pathname} base={base} />
        </SidebarContent>

        <SidebarFooter>
          <AccountMenu session={session} variant="sidebar" side="top" />
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="pt-14">
        <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-10">
          <ProjectHeader detail={detail} />
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
