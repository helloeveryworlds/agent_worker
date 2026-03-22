import { useState, useMemo } from "react";
import {
  FolderOpen,
  Folder,
  FileCode2,
  FileJson,
  FileText,
  ChevronRight,
  ChevronDown,
  Files,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

// ---------- Types ----------

export interface FileNode {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
  content?: string;
}

export interface FileMap {
  [path: string]: string; // path -> content
}

interface FileExplorerProps {
  files: FileMap;
  activeFilePath: string | null;
  onFileSelect: (path: string) => void;
}

// ---------- Helpers ----------

/**
 * Build a nested tree from a flat path->content map.
 * e.g. { "src/api/index.js": "..." } => nested FileNode tree
 */
export function buildFileTree(files: FileMap): FileNode[] {
  const root: FileNode[] = [];

  const sortedPaths = Object.keys(files).sort();

  for (const filePath of sortedPaths) {
    const parts = filePath.split("/").filter(Boolean);
    let currentLevel = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isFile = i === parts.length - 1;
      const currentPath = parts.slice(0, i + 1).join("/");

      const existing = currentLevel.find((n) => n.name === part);

      if (existing) {
        if (!isFile && existing.type === "directory") {
          currentLevel = existing.children || [];
        }
      } else {
        const newNode: FileNode = {
          name: part,
          path: currentPath,
          type: isFile ? "file" : "directory",
          children: isFile ? undefined : [],
          content: isFile ? files[filePath] : undefined,
        };
        currentLevel.push(newNode);
        if (!isFile) {
          currentLevel = newNode.children!;
        }
      }
    }
  }

  return root;
}

// ---------- File Icon ----------

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "json":
      return <FileJson className="w-3.5 h-3.5 text-yellow-400 shrink-0" />;
    case "js":
    case "ts":
    case "tsx":
    case "jsx":
      return <FileCode2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
    case "html":
      return <FileCode2 className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
    case "css":
      return <FileCode2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
    case "svg":
      return <FileCode2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    default:
      return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  }
}

// ---------- Tree Node ----------

function TreeNode({
  node,
  depth,
  activeFilePath,
  onFileSelect,
}: {
  node: FileNode;
  depth: number;
  activeFilePath: string | null;
  onFileSelect: (path: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const isActive = node.path === activeFilePath;

  if (node.type === "directory") {
    return (
      <div>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center gap-1.5 px-2 py-1 text-xs text-slate-300 hover:bg-[#1E2030] rounded transition-colors"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
          )}
          {isOpen ? (
            <FolderOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {isOpen && node.children && (
          <div>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                activeFilePath={activeFilePath}
                onFileSelect={onFileSelect}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      onClick={() => onFileSelect(node.path)}
      className={`w-full flex items-center gap-1.5 px-2 py-1 text-xs rounded transition-colors ${
        isActive
          ? "bg-indigo-500/20 text-indigo-300 border-l-2 border-indigo-500"
          : "text-slate-400 hover:bg-[#1E2030] hover:text-slate-200"
      }`}
      style={{ paddingLeft: `${depth * 12 + 20}px` }}
    >
      {getFileIcon(node.name)}
      <span className="truncate">{node.name}</span>
    </button>
  );
}

// ---------- Main Component ----------

export default function FileExplorer({
  files,
  activeFilePath,
  onFileSelect,
}: FileExplorerProps) {
  const tree = useMemo(() => buildFileTree(files), [files]);
  const fileCount = Object.keys(files).length;

  return (
    <div className="flex flex-col h-full bg-[#0D0E12]">
      <div className="px-3 py-2.5 border-b border-[#1E2030] flex items-center justify-between shrink-0">
        <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
          <Files className="w-3.5 h-3.5 text-indigo-400" />
          Explorer
        </h3>
        {fileCount > 0 && (
          <span className="text-[10px] text-slate-500">{fileCount} files</span>
        )}
      </div>
      <ScrollArea className="flex-1 py-1">
        {tree.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-600 py-8">
            <Folder className="w-6 h-6 mb-2" />
            <p className="text-[10px]">Files will appear here...</p>
          </div>
        ) : (
          tree.map((node) => (
            <TreeNode
              key={node.path}
              node={node}
              depth={0}
              activeFilePath={activeFilePath}
              onFileSelect={onFileSelect}
            />
          ))
        )}
      </ScrollArea>
    </div>
  );
}