import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AppShell } from '../../components/layout/AppShell';
import { useAuthStore } from '../../auth/authStore';
import { useOrgStore, type Project } from '../../org/orgStore';
import { useStitchStore } from '../../store/useStitchStore';
import { checkBackendHealth } from '../../services/apiClient';
import {
  checkAiGenerationLimit,
  checkProjectLimit,
  checkRepoLimit,
  getLimit,
  isUnlimited,
  PLANS,
} from '../../business/plans';
import type { DesignPresetId } from '../../types/repostitch';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  Mono,
  StatusDot,
  Title,
} from '../../design-system';
import { relativeTime } from '../../lib/format';

function statusTone(status: Project['status']): 'success' | 'warning' | 'neutral' {
  if (status === 'live') return 'success';
  if (status === 'draft') return 'warning';
  return 'neutral';
}

function StatCard({ label, value, hint, tone = 'secondary' }: { label: string; value: string; hint: string; tone?: 'primary' | 'secondary' | 'success' | 'warning' }) {
  return (
    <Card variant="minimal" padding="md" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Mono className="text-[11px] uppercase tracking-wider">{label}</Mono>
        <StatusDot tone={tone} />
      </div>
      <div className="font-display text-headline-lg text-on-background leading-none">{value}</div>
      <Mono className="text-[11px]">{hint}</Mono>
    </Card>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const {
    org,
    projects,
    members,
    audit,
    usage,
    createProject: createOrgProject,
    deleteProject,
    hydrateProjectsFromServer,
    hydrateBillingFromServer,
  } = useOrgStore();
  const launchWorkspaceWithRepos = useStitchStore((s) => s.launchWorkspaceWithRepos);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [reposInput, setReposInput] = useState('shadcn/ui, open-webui');
  const [presetId, setPresetId] = useState<DesignPresetId>('framer');
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    void checkBackendHealth().then((health) => {
      setApiConnected(Boolean(health));
      if (health) {
        void hydrateProjectsFromServer();
        void hydrateBillingFromServer();
      }
    });
  }, [hydrateProjectsFromServer, hydrateBillingFromServer]);

  const plan = PLANS[org.plan];
  const projectLimit = getLimit(org.plan, 'projects');
  const repoLimit = getLimit(org.plan, 'reposPerProject');
  const reposTotal = projects.reduce((sum, p) => sum + p.repos, 0);
  const aiLimit = getLimit(org.plan, 'aiGenerationsPerMonth');
  const aiUsed = usage?.aiGenerations ?? 0;
  const projectBlock = checkProjectLimit(org.plan, projects.length);
  const aiBlock = checkAiGenerationLimit(org.plan, aiUsed);
  const parsedRepos = reposInput
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const repoBlock = checkRepoLimit(org.plan, parsedRepos.length);
  const activeDialogBlock = limitError ?? projectBlock ?? repoBlock;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const createProject = () => {
    if (!name.trim()) return;
    if (projectBlock) {
      setLimitError(projectBlock);
      return;
    }
    if (repoBlock) {
      setLimitError(repoBlock);
      return;
    }
    const result = createOrgProject({ name, description, repoSlugs: parsedRepos, presetId });
    if (!result.ok) {
      setLimitError(result.error);
      return;
    }
    const project = result.project;
    setLimitError(null);
    setDialogOpen(false);
    setName('');
    setDescription('');
    setReposInput('shadcn/ui, open-webui');
    void launchWorkspaceWithRepos(parsedRepos, [], {
      projectTitle: project.name,
      prompt: description || project.name,
      presetId,
      autoBuild: true,
    });
    navigate('/workspace');
  };

  const openProject = (project: Project) => {
    void launchWorkspaceWithRepos(project.repoSlugs ?? [], [], {
      projectTitle: project.name,
      prompt: project.description || project.name,
      presetId: project.presetId,
      autoBuild: true,
    });
    navigate('/workspace');
  };

  return (
    <AppShell
      title={`${greeting}${user ? `, ${user.name.split(' ')[0]}` : ''}`}
      subtitle={`${org.name} · ${plan.name} plan · ${org.billingCycle} billing`}
      actions={
        <>
          <Badge variant="soft" tone={apiConnected ? 'success' : 'neutral'}>
            <StatusDot tone={apiConnected ? 'success' : 'neutral'} className="mr-1" />
            {apiConnected ? 'API synced' : 'Local-first'}
          </Badge>
          <Button variant="outline" size="md" onClick={() => navigate('/templates')}>
            Browse templates
          </Button>
          <Button variant="primary" size="md" onClick={() => setDialogOpen(true)}>
            New stitch
          </Button>
        </>
      }
    >
      {/* Plan limit banner */}
      {(projectBlock || aiBlock) && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-warning/40 bg-warning/10 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <div className="font-label text-label-lg text-on-surface">
              {projectBlock ? 'Project limit reached' : 'Monthly AI credit limit reached'}
            </div>
            <p className="text-body-md text-warning mt-0.5">{projectBlock ?? aiBlock}</p>
          </div>
          <Button variant="primary" size="sm" onClick={() => navigate('/settings?tab=billing&upgrade=pro')}>
            Upgrade plan
          </Button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <StatCard
          label="Projects"
          value={String(projects.length)}
          hint={`${isUnlimited(projectLimit) ? 'Unlimited' : projectLimit} allowed on ${plan.name}`}
          tone="primary"
        />
        <StatCard label="Repos stitched" value={String(reposTotal)} hint="Across all projects" tone="secondary" />
        <StatCard label="Team members" value={String(members.length)} hint={`${members.filter((m) => m.status === 'active').length} active`} tone="success" />
        <StatCard
          label="AI credits"
          value={isUnlimited(aiLimit) ? '∞' : `${aiUsed}/${aiLimit}`}
          hint="This billing period"
          tone="warning"
        />
      </div>

      {/* Projects + activity */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-gutter-md mt-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <Title className="text-title-md text-on-surface">Your projects</Title>
            <Link to="/templates" className="font-label text-label-md text-secondary hover:underline">
              Browse templates
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {projects.map((project) => (
              <Card
                key={project.id}
                variant="action"
                padding="lg"
                className="framer-card-hover gap-3"
                footer={
                  <div className="flex items-center justify-between">
                    <Mono className="tabular-nums">{relativeTime(project.updatedAt)}</Mono>
                    <div className="flex items-center gap-1.5">
                      {confirmDeleteId === project.id ? (
                        <>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              deleteProject(project.id);
                              setConfirmDeleteId(null);
                            }}
                          >
                            Confirm
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(project.id)}
                        >
                          Delete
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openProject(project)}>
                        Open
                      </Button>
                    </div>
                  </div>
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded flex items-center justify-center shrink-0"
                      style={{ background: `linear-gradient(135deg, hsl(${project.hue} 70% 55% / 0.35), hsl(${(project.hue + 50) % 360} 70% 55% / 0.2))` }}
                      aria-hidden="true"
                    >
                      <svg className="w-4 h-4 text-on-surface" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                        <rect x="3" y="3" width="7" height="7" rx="1.5" />
                        <rect x="14" y="3" width="7" height="7" rx="1.5" />
                        <rect x="3" y="14" width="7" height="7" rx="1.5" />
                        <rect x="14" y="14" width="7" height="7" rx="1.5" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <Title className="text-title-md text-on-surface truncate">{project.name}</Title>
                      <Mono className="text-[11px] truncate block">{project.slug}</Mono>
                    </div>
                  </div>
                  <Badge variant="soft" tone={statusTone(project.status)} className="shrink-0 capitalize">
                    {project.status}
                  </Badge>
                </div>
                <p className="text-body-md text-on-surface-muted line-clamp-2">{project.description}</p>
                {project.repoSlugs && project.repoSlugs.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {project.repoSlugs.slice(0, 3).map((slug) => (
                      <span
                        key={slug}
                        className="px-2 py-0.5 rounded bg-surface-muted border border-outline font-mono text-[11px] text-on-surface-muted"
                      >
                        {slug}
                      </span>
                    ))}
                  </div>
                ) : (
                  <Mono className="text-[11px]">{project.repos} repos linked</Mono>
                )}
              </Card>
            ))}

            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="rounded-md border border-dashed border-outline hover:border-primary/60 bg-surface/30 hover:bg-surface/60 transition-colors min-h-[180px] flex flex-col items-center justify-center gap-2 text-on-surface-muted hover:text-on-surface"
            >
              <span className="w-9 h-9 rounded-full border border-outline-strong flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
              </span>
              <span className="font-label text-label-md">New stitch</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Title className="text-title-md text-on-surface">Recent activity</Title>
          <Card variant="minimal" padding="none" className="divide-y divide-outline">
            {audit.slice(0, 7).map((entry) => (
              <div key={entry.id} className="flex items-start gap-2.5 p-3">
                <StatusDot
                  tone={entry.severity === 'critical' ? 'error' : entry.severity === 'warning' ? 'warning' : 'secondary'}
                  className="mt-1.5 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-on-surface truncate">
                    {entry.action}
                  </div>
                  <div className="text-body-md text-on-surface-muted truncate">{entry.target}</div>
                  <Mono className="text-[10px]">{entry.actor} · {relativeTime(entry.at)}</Mono>
                </div>
              </div>
            ))}
          </Card>
          <Button variant="outline" size="sm" fullWidth onClick={() => navigate('/settings?tab=audit')}>
            View audit log
          </Button>
        </div>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => {
          setDialogOpen(false);
          setLimitError(null);
        }}
        title="Create a new stitch"
        description="Name your project. You can wire repositories on the canvas next."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDialogOpen(false);
                setLimitError(null);
              }}
            >
              Cancel
            </Button>
            {activeDialogBlock ? (
              <Button
                variant="primary"
                onClick={() => {
                  setDialogOpen(false);
                  navigate('/settings?tab=billing&upgrade=pro');
                }}
              >
                Upgrade plan
              </Button>
            ) : (
              <Button variant="primary" onClick={createProject} disabled={!name.trim()}>
                Create &amp; open canvas
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {activeDialogBlock && (
            <div
              role="alert"
              className="rounded border border-warning/40 bg-warning/10 px-3 py-2.5 text-body-md text-warning"
            >
              {activeDialogBlock}
            </div>
          )}
          <Input label="Project name" placeholder="AI Agent Studio" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Input
            label="What are you building?"
            placeholder="Describe the product so RepoStitch can suggest repos…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Input
            label="Starter repositories (comma-separated)"
            placeholder="shadcn/ui, open-webui, excalidraw"
            value={reposInput}
            onChange={(e) => {
              setReposInput(e.target.value);
              setLimitError(null);
            }}
            hint={
              isUnlimited(repoLimit)
                ? `${parsedRepos.length} repos selected.`
                : `${parsedRepos.length}/${repoLimit} repos allowed per stitch on ${plan.name}.`
            }
            error={repoBlock ?? undefined}
          />
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface-muted">Visual aesthetic</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'framer', label: 'Framer Kinetic' },
                  { id: 'webflow', label: 'Webflow Editorial' },
                  { id: 'obsidian', label: 'Obsidian DevTool' },
                  { id: 'dark-ops', label: 'Dark-Ops HUD' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPresetId(item.id)}
                  className={`px-2.5 py-1.5 rounded border font-label text-label-md text-left transition-colors ${
                    presetId === item.id
                      ? 'bg-primary-soft border-primary/50 text-on-primary-soft'
                      : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <Mono className="text-[11px]">
            {isUnlimited(projectLimit) ? 'Unlimited projects on your plan.' : `${projects.length}/${projectLimit} projects used.`}
          </Mono>
        </div>
      </Dialog>
    </AppShell>
  );
}