import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Play, Clock, CheckCircle2, XCircle, Loader2,
  Layers, ExternalLink, RefreshCw, Trash2,
} from "lucide-react";

interface Project {
  id: number;
  title: string;
  prompt: string;
  status: string;
  has_preview: boolean;
  container_status?: string;
  created_at?: string;
  updated_at?: string;
}

interface ProjectsDrawerProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projects: Project[];
  onOpenProject: (projectId: number) => Promise<void>;
  onDeleteProject: (projectId: number) => Promise<void>;
}

const STATUS_META: Record<string, { label: string; icon: React.ReactNode; cls: string }> = {
  completed: {
    label: "Completed",
    icon: <CheckCircle2 className="w-3 h-3" />,
    cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  building: {
    label: "Building",
    icon: <Loader2 className="w-3 h-3 animate-spin" />,
    cls: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
  },
  failed: {
    label: "Failed",
    icon: <XCircle className="w-3 h-3" />,
    cls: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  planning: {
    label: "Planning",
    icon: <Clock className="w-3 h-3" />,
    cls: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  },
};

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? {
    label: status,
    icon: <Clock className="w-3 h-3" />,
    cls: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  };
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${meta.cls}`}>
      {meta.icon}
      {meta.label}
    </span>
  );
}

function formatDate(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ProjectsDrawer({
  open,
  onOpenChange,
  projects,
  onOpenProject,
  onDeleteProject,
}: ProjectsDrawerProps) {
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const handleOpen = async (id: number) => {
    setLoadingId(id);
    try {
      await onOpenProject(id);
      onOpenChange(false);
    } finally {
      setLoadingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await onDeleteProject(id);
    } finally {
      setDeletingId(null);
    }
  };

  const completed = projects.filter((p) => p.has_preview);
  const others = projects.filter((p) => !p.has_preview);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[380px] bg-[#0D0E12] border-[#1E2030] flex flex-col p-0">
        <SheetHeader className="px-5 py-4 border-b border-[#1E2030] shrink-0">
          <SheetTitle className="flex items-center gap-2 text-white">
            <Layers className="w-5 h-5 text-indigo-400" />
            My Projects
            <span className="ml-auto text-xs font-normal text-slate-500">
              {projects.length} total
            </span>
          </SheetTitle>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="p-4 space-y-6">
            {projects.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-[#12131A] border border-[#1E2030] flex items-center justify-center mb-4">
                  <Layers className="w-7 h-7 text-slate-600" />
                </div>
                <p className="text-sm text-slate-400 font-medium mb-1">No projects yet</p>
                <p className="text-xs text-slate-600">Build something to see it here</p>
              </div>
            ) : (
              <>
                {completed.length > 0 && (
                  <section>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                      With Preview
                    </p>
                    <div className="space-y-2">
                      {completed.map((p) => (
                        <ProjectCard
                          key={p.id}
                          project={p}
                          loading={loadingId === p.id}
                          deleting={deletingId === p.id}
                          onOpen={handleOpen}
                          onDelete={handleDelete}
                        />
                      ))}
                    </div>
                  </section>
                )}
                {others.length > 0 && (
                  <section>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                      Other
                    </p>
                    <div className="space-y-2">
                      {others.map((p) => (
                        <ProjectCard
                          key={p.id}
                          project={p}
                          loading={loadingId === p.id}
                          deleting={deletingId === p.id}
                          onOpen={handleOpen}
                          onDelete={handleDelete}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

function ProjectCard({
  project,
  loading,
  deleting,
  onOpen,
  onDelete,
}: {
  project: Project;
  loading: boolean;
  deleting: boolean;
  onOpen: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDelete) {
      onDelete(project.id);
    } else {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
    }
  };

  return (
    <div className="group rounded-xl bg-[#12131A] border border-[#1E2030] hover:border-indigo-500/30 p-3.5 transition-colors">
      <div className="flex items-start justify-between gap-2 mb-2">
        <p className="text-sm font-medium text-slate-200 leading-snug line-clamp-2 flex-1">
          {project.title}
        </p>
        <StatusBadge status={project.status} />
      </div>

      <p className="text-xs text-slate-500 line-clamp-1 mb-3">{project.prompt}</p>

      <div className="flex items-center justify-between">
        <span className="text-[11px] text-slate-600">{formatDate(project.created_at)}</span>
        <div className="flex items-center gap-2">
          {project.has_preview && (
            <button
              onClick={() => onOpen(project.id)}
              disabled={loading || deleting}
              className="flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Resuming...
                </>
              ) : (
                <>
                  <ExternalLink className="w-3.5 h-3.5" /> Open
                </>
              )}
            </button>
          )}
          <button
            onClick={handleDeleteClick}
            disabled={deleting}
            className={`flex items-center gap-1 text-xs font-medium transition-colors disabled:opacity-50 ${
              confirmDelete
                ? "text-red-400 hover:text-red-300"
                : "text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100"
            }`}
          >
            {deleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            {confirmDelete && "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
