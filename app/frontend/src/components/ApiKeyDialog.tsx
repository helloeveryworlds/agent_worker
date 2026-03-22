import { useState, useEffect } from "react";
import { KeyRound, Trash2, Eye, EyeOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { authApi } from "@/lib/auth";
import { toast } from "sonner";

interface ApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ApiKeyDialog({ open, onOpenChange }: ApiKeyDialogProps) {
  const [keyInput, setKeyInput] = useState("");
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [isKeySet, setIsKeySet] = useState(false);
  const [showInput, setShowInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (open) {
      fetchStatus();
    }
  }, [open]);

  const fetchStatus = async () => {
    setFetching(true);
    try {
      const status = await authApi.getApiKeyStatus();
      setIsKeySet(status.is_set);
      setMaskedKey(status.masked_key ?? null);
    } catch {
      // ignore
    } finally {
      setFetching(false);
    }
  };

  const handleSave = async () => {
    if (!keyInput.trim()) return;
    setLoading(true);
    try {
      await authApi.saveApiKey(keyInput.trim());
      toast.success("API key saved");
      setKeyInput("");
      setShowInput(false);
      await fetchStatus();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Failed to save API key");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    setLoading(true);
    try {
      await authApi.deleteApiKey();
      toast.success("API key removed");
      setIsKeySet(false);
      setMaskedKey(null);
      setKeyInput("");
      setShowInput(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Failed to remove API key");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#13141C] border border-[#1E2030] text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <KeyRound className="w-4 h-4 text-indigo-400" />
            OpenAI API Key
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Your key is encrypted and stored securely. Used when building projects.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 pt-1">
          {fetching ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : isKeySet ? (
            <div className="flex items-center justify-between bg-[#1A1B23] rounded-lg px-4 py-3 border border-[#2E3048]">
              <span className="text-sm text-slate-300 font-mono">{maskedKey}</span>
              <button
                onClick={handleDelete}
                disabled={loading}
                className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-500">No API key set.</p>
          )}

          {!showInput && (
            <button
              onClick={() => setShowInput(true)}
              className="text-sm text-indigo-400 hover:text-indigo-300 transition-colors text-left"
            >
              {isKeySet ? "Replace key" : "+ Add API key"}
            </button>
          )}

          {showInput && (
            <div className="flex flex-col gap-3">
              <div className="relative">
                <input
                  type={showInput ? "text" : "password"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="sk-..."
                  className="w-full px-4 py-2.5 pr-10 rounded-lg bg-[#1A1B23] border border-[#2E3048] text-white text-sm placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                  onKeyDown={(e) => e.key === "Enter" && handleSave()}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowInput((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  {showInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleSave}
                  disabled={loading || !keyInput.trim()}
                  className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? "Saving..." : "Save"}
                </button>
                <button
                  onClick={() => { setShowInput(false); setKeyInput(""); }}
                  disabled={loading}
                  className="px-4 py-2 bg-[#1A1B23] hover:bg-[#22232E] text-slate-400 text-sm rounded-lg border border-[#2E3048] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
