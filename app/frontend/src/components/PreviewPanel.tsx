import { ExternalLink, Monitor, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PreviewPanelProps {
  previewUrl: string | null;
  isBuilding: boolean;
  projectStatus: string;
}

export default function PreviewPanel({
  previewUrl,
  isBuilding,
  projectStatus,
}: PreviewPanelProps) {
  const handleRefresh = () => {
    const iframe = document.getElementById(
      "preview-iframe"
    ) as HTMLIFrameElement;
    if (iframe && previewUrl) {
      iframe.src = previewUrl;
    }
  };

  const handleOpenExternal = () => {
    if (previewUrl) {
      window.open(previewUrl, "_blank");
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0D0E12]">
      {/* Panel Header */}
      <div className="px-4 py-2.5 border-b border-[#1E2030] flex items-center justify-between shrink-0">
        <h2 className="text-xs font-semibold text-white flex items-center gap-2">
          <Monitor className="w-3.5 h-3.5 text-cyan-400" />
          Preview
          {projectStatus === "completed" && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              LIVE
            </span>
          )}
        </h2>
        {previewUrl && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-slate-400 hover:text-white hover:bg-[#1E2030]"
              onClick={handleRefresh}
            >
              <RefreshCw className="w-3 h-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-slate-400 hover:text-white hover:bg-[#1E2030]"
              onClick={handleOpenExternal}
            >
              <ExternalLink className="w-3 h-3" />
            </Button>
          </div>
        )}
      </div>

      {/* Preview Content */}
      <div className="flex-1 relative">
        {previewUrl ? (
          <iframe
            id="preview-iframe"
            src={previewUrl}
            className="w-full h-full border-0"
            title="App Preview"
            sandbox="allow-scripts allow-forms allow-popups allow-modals"
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center p-6">
            {isBuilding ? (
              <>
                <div className="w-14 h-14 rounded-2xl bg-[#12131A] border border-[#1E2030] flex items-center justify-center mb-4">
                  <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
                </div>
                <h3 className="text-sm font-medium text-white mb-1">
                  Building your app...
                </h3>
                <p className="text-xs text-slate-500">
                  Watch the code appear in the editor panel.
                </p>
              </>
            ) : (
              <>
                <div
                  className="w-16 h-16 rounded-2xl bg-cover bg-center mb-4 opacity-60"
                  style={{
                    backgroundImage: `url(https://mgx-backend-cdn.metadl.com/generate/images/1048702/2026-03-21/b01973af-381b-487d-8be2-b11b4d715937.png)`,
                  }}
                />
                <h3 className="text-sm font-medium text-white mb-1">
                  No preview yet
                </h3>
                <p className="text-xs text-slate-500 max-w-[220px]">
                  Submit a prompt to generate your web app. The preview will
                  render here.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}