import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import type { Node } from "@xyflow/react";
import type { FileContentData, GraphEdgeData, GraphNodeData } from "../types/api";

const elk = new ELK();

export const ISOLATED_FOLDER_ID = "__isolated__";

const COLLAPSED_FOLDER_W = 225;
const COLLAPSED_FOLDER_H = 46;
const FILE_NODE_W = 240;
const FILE_NODE_H = 62;

export interface ProcessedGraph {
  effectiveNodes: GraphNodeData[];
  childCounts: Map<string, number>;
  isolatedFilePaths: Set<string>;
}

/**
 * Group files with zero internal import edges into a separate `__isolated__` folder,
 * and prune any real folders that have no remaining connected descendants.
 */
export function groupIsolatedFiles(
  rawNodes: GraphNodeData[],
  rawEdges: GraphEdgeData[]
): ProcessedGraph {
  const connected = new Set<string>();
  for (const e of rawEdges) {
    connected.add(e.source);
    connected.add(e.target);
  }

  const isolatedFilePaths = new Set<string>();
  const connectedFiles: GraphNodeData[] = [];
  const isolatedFiles: GraphNodeData[] = [];

  for (const n of rawNodes) {
    if (n.node_type === "file") {
      if (connected.has(n.path)) {
        connectedFiles.push(n);
      } else {
        isolatedFilePaths.add(n.path);
        isolatedFiles.push({
          ...n,
          parent_path: ISOLATED_FOLDER_ID,
        });
      }
    }
  }

  const activeFolders = new Set<string>();
  for (const f of connectedFiles) {
    const parts = f.path.split("/");
    for (let i = 1; i < parts.length; i++) {
      activeFolders.add(parts.slice(0, i).join("/"));
    }
  }

  const effectiveNodes: GraphNodeData[] = [
    ...rawNodes.filter((n) => n.node_type === "folder" && activeFolders.has(n.path)),
    ...connectedFiles,
  ];

  if (isolatedFiles.length > 0) {
    effectiveNodes.push({
      id: ISOLATED_FOLDER_ID,
      path: ISOLATED_FOLDER_ID,
      name: "isolated (no imports)",
      parent_path: "",
      node_type: "folder",
    });
    effectiveNodes.push(...isolatedFiles);
  }

  const childCounts = new Map<string, number>();
  for (const n of effectiveNodes) {
    if (n.parent_path) {
      childCounts.set(n.parent_path, (childCounts.get(n.parent_path) ?? 0) + 1);
    }
  }

  return { effectiveNodes, childCounts, isolatedFilePaths };
}

/**
 * Compute pure geometric layout using ELK.js (only depends on structure & expandedFolders).
 */
export async function computeElkPositions(params: {
  effectiveNodes: GraphNodeData[];
  rawEdges: GraphEdgeData[];
  childCounts: Map<string, number>;
  files: Record<string, FileContentData>;
  expandedFolders: Set<string>;
}): Promise<Node[]> {
  const { effectiveNodes, rawEdges, childCounts, files, expandedFolders } = params;

  const isVisible = (node: GraphNodeData): boolean => {
    if (!node.parent_path) return true;
    if (node.parent_path === ISOLATED_FOLDER_ID) {
      return expandedFolders.has(ISOLATED_FOLDER_ID);
    }
    const parts = node.parent_path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const ancestor = parts.slice(0, i).join("/");
      if (!expandedFolders.has(ancestor)) return false;
    }
    return true;
  };

  const visibleNodes = effectiveNodes.filter(isVisible);
  if (visibleNodes.length === 0) return [];

  const visibleIds = new Set(visibleNodes.map((n) => n.id));
  const nodeById = new Map(visibleNodes.map((n) => [n.id, n]));

  const childrenByParent = new Map<string, GraphNodeData[]>();
  for (const n of visibleNodes) {
    const parent = n.parent_path || "";
    const list = childrenByParent.get(parent) ?? [];
    list.push(n);
    childrenByParent.set(parent, list);
  }

  const buildElkNode = (n: GraphNodeData): ElkNode => {
    if (n.node_type === "folder") {
      const isExpanded = expandedFolders.has(n.id);
      if (isExpanded) {
        const kids = (childrenByParent.get(n.id) ?? []).map(buildElkNode);
        return {
          id: n.id,
          layoutOptions: {
            "elk.algorithm": "layered",
            "elk.direction": "RIGHT",
            "elk.padding": "[top=36,left=10,bottom=10,right=10]",
            "elk.spacing.nodeNode": "12",
            "elk.layered.spacing.nodeNodeBetweenLayers": "36",
          },
          children: kids,
        };
      }
      return {
        id: n.id,
        width: COLLAPSED_FOLDER_W,
        height: COLLAPSED_FOLDER_H,
      };
    }
    return {
      id: n.id,
      width: FILE_NODE_W,
      height: FILE_NODE_H,
    };
  };

  const rootChildren = (childrenByParent.get("") ?? []).map(buildElkNode);

  const visibleEdges = rawEdges
    .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
    .map((e) => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
    }));

  const elkGraph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.separateConnectedComponents": "true",
      "elk.spacing.componentComponent": "12",
      "elk.spacing.nodeNode": "12",
      "elk.layered.spacing.nodeNodeBetweenLayers": "36",
    },
    children: rootChildren,
    edges: visibleEdges,
  };

  const layouted = await elk.layout(elkGraph);

  const rfNodes: Node[] = [];

  const flatten = (elkNode: ElkNode, parentId?: string) => {
    if (elkNode.id !== "root") {
      const orig = nodeById.get(elkNode.id);
      if (orig) {
        const x = Number.isFinite(elkNode.x) ? (elkNode.x as number) : 0;
        const y = Number.isFinite(elkNode.y) ? (elkNode.y as number) : 0;
        const w = Number.isFinite(elkNode.width) ? Math.max(elkNode.width as number, 234) : 234;
        const h = Number.isFinite(elkNode.height) ? Math.max(elkNode.height as number, 96) : 96;

        if (orig.node_type === "folder") {
          const isExpanded = expandedFolders.has(orig.id);
          rfNodes.push({
            id: orig.id,
            type: isExpanded ? "folderBox" : "folder",
            position: { x, y },
            zIndex: isExpanded ? 0 : 5,
            draggable: false,
            selectable: !isExpanded,
            ...(parentId ? { parentId, extent: "parent" as const } : {}),
            style: isExpanded ? { width: w, height: h } : undefined,
            data: {
              label: orig.name,
              path: orig.path,
              childCount: childCounts.get(orig.path) ?? 0,
              expanded: isExpanded,
              isIsolated: orig.id === ISOLATED_FOLDER_ID,
            },
          });
        } else {
          rfNodes.push({
            id: orig.id,
            type: "file",
            position: { x, y },
            zIndex: 10,
            ...(parentId ? { parentId, extent: "parent" as const } : {}),
            data: {
              label: orig.name,
              path: orig.path,
              lineCount: files[orig.path]?.line_count ?? 0,
              selected: false,
              connectionRole: null,
              cited: false,
              dimmed: false,
            },
          });
        }
      }
    }

    for (const child of elkNode.children ?? []) {
      flatten(child, elkNode.id === "root" ? undefined : elkNode.id);
    }
  };

  flatten(layouted);
  return rfNodes;
}
