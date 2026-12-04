import { vectorBounds } from '../lib/vector';
import { absBoxOf, chainOf, flowsChildren, inFlow, isContainer, originOf, subtreeIds, takesDrops } from '../lib/tree';
import { BOOLEANABLE, dToVectorData, shapeD, withCrossings } from '../lib/boolean';
import { healDelete } from '../lib/vectorEdit';
import { create } from 'zustand';
import {
  DeviceFrame,
  SectionFrame,
  UIElement,
  UIElementType,
  ElementStyle,
  SemanticProperties,
  VectorData,
  VectorPoint,
  VectorFace,
  AutoLayoutSettings,
  DesignVariable,
  CanvasComment
} from '../types/components';
import { ToolMode, ViewportTransform, CanvasSettings, DragState, SnapGuide, RulerGuide } from '../types/canvas';
import { PrototypeInteraction, PrototypeFlow } from '../types/prototype';
import { STARTER_PROJECTS } from '../presets/starterProjects';
import { DevicePreset, DEVICE_PRESETS } from '../presets/devicePresets';
import { COMPONENT_TEMPLATES } from '../presets/uiComponentDefs';
import { inferLayout, inside, paddingAround, type Box } from '../lib/layoutInfer';

// A few tools are named for what they make rather than by the element type
// they make. Placed straight through, the Input tool made an element of type
// "input" - which no renderer knows, so a field you could never type into -
// and the Sticky tool a "sticky". Every tool goes through this first.
export const toolToElementType = (tool: string): UIElementType => {
  switch (tool) {
    case 'input':  return 'textInput';
    case 'sticky': return 'stickyNote';
    default:       return tool as UIElementType;
  }
};

export interface HistorySnapshot {
  frames: DeviceFrame[];
  sections: SectionFrame[];
  elements: UIElement[];
}

export interface SavedProjectMeta {
  id: string;
  name: string;
  updatedAt: string;
  frameCount: number;
  elementCount: number;
}

export interface ProjectState {
  // Project Meta
  projectId: string;
  projectName: string;
  isSaved: boolean;
  lastSavedAt: string | null;
  activeProjectId: string;
  editorMode: 'design' | 'prototype';
  isProjectMenuOpen: boolean;
  savedProjects: SavedProjectMeta[];

  // Sidebar visibility
  isLeftSidebarOpen: boolean;
  isRightSidebarOpen: boolean;

  // Canvas Data
  frames: DeviceFrame[];
  sections: SectionFrame[];
  elements: UIElement[];
  prototypeFlows: PrototypeFlow[];
  variables: DesignVariable[];
  comments: CanvasComment[];

  // Selection & Interactions
  selectedFrameIds: string[];
  selectedSectionIds: string[];
  selectedElementIds: string[];
  selectedVectorPointIds: string[];
  hoveredElementId: string | null;
  hoveredFrameId: string | null;
  activeTool: ToolMode;
  viewport: ViewportTransform;
  canvasSettings: CanvasSettings;
  dragState: DragState;
  snapGuides: SnapGuide[];
  // Guides pulled out of the rulers (saved with the project)
  guides: RulerGuide[];
  addGuide: (axis: 'x' | 'y', pos: number) => string;
  moveGuide: (id: string, pos: number) => void;
  removeGuide: (id: string) => void;

  // Vector / Pen Tool Mode State
  isVectorEditing: boolean;
  editingVectorId: string | null;
  vectorTool: 'pen' | 'select' | 'bucket' | 'bend';
  activeVectorData: VectorData | null;
  // The path as it was before editing started (null for a new one), so
  // cancelling puts it back.
  vectorOriginal: UIElement | null;

  // Direct Inline Text Editing
  inlineEditingElementId: string | null;
  // the gradient fill whose paint editor is open: its handles show on the canvas
  editingFill: { elementId: string; fillId: string } | null;

  // Prototype Wiring State
  isWiring: boolean;
  wireSourceElementId: string | null;
  wireSourceFrameId: string | null;
  wireMousePos: { x: number; y: number } | null;

  // Live Prototype Player State
  isPlaying: boolean;
  currentPlayingFrameId: string | null;
  activeOverlays: { frameId?: string; elementId?: string; type: string }[];
  prototypeNavigationHistory: string[];

  // Undo / Redo History
  history: HistorySnapshot[];
  historyIndex: number;

  // Actions
  setProjectName: (name: string) => void;
  setEditorMode: (mode: 'design' | 'prototype') => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  toggleProjectMenu: () => void;
  openProjectMenu: () => void;
  closeProjectMenu: () => void;
  setActiveTool: (tool: ToolMode) => void;
  setViewport: (transform: Partial<ViewportTransform>) => void;
  setZoom: (zoom: number) => void;
  panBy: (dx: number, dy: number) => void;
  resetZoom: () => void;
  zoomToFit: () => void;
  updateCanvasSettings: (settings: Partial<CanvasSettings>) => void;

  // Selection Actions
  selectElement: (id: string, multi?: boolean) => void;
  selectFrame: (id: string, multi?: boolean) => void;
  selectSection: (id: string, multi?: boolean) => void;
  selectVectorPoint: (id: string, multi?: boolean) => void;
  clearSelection: () => void;
  // Replace the selection wholesale - a box select picks many at once.
  setSelection: (elementIds: string[], frameIds?: string[]) => void;
  // Paste copies of elements (from copy/cut): new ids, each placed by the
  // caller (parent and x/y already set), all selected afterwards.
  pasteElements: (elements: UIElement[]) => void;
  setHoveredElement: (id: string | null) => void;
  setHoveredFrame: (id: string | null) => void;

  // Inline Text Editing
  setInlineEditingElementId: (id: string | null) => void;
  setEditingFill: (f: { elementId: string; fillId: string } | null) => void;

  // Frame CRUD & Layer Controls
  addFrame: (preset: DevicePreset, x?: number, y?: number) => string;
  addCustomFrame: (x: number, y: number, width: number, height: number, name?: string) => string;
  updateFrame: (id: string, updates: Partial<DeviceFrame>) => void;
  updateFrameDimensions: (id: string, width: number, height: number) => void;
  deleteFrame: (id: string) => void;
  duplicateFrame: (id: string) => void;
  toggleFrameOrientation: (id: string) => void;
  toggleFrameLock: (id: string) => void;
  toggleFrameHidden: (id: string) => void;
  toggleFrameCollapsed: (id: string) => void;
  moveFrame: (id: string, dx: number, dy: number) => void;
  updateFramePosition: (id: string, x: number, y: number) => void;

  // Section CRUD
  addSection: (x: number, y: number, width?: number, height?: number, name?: string) => string;
  updateSection: (id: string, updates: Partial<SectionFrame>) => void;
  deleteSection: (id: string) => void;
  moveSection: (id: string, dx: number, dy: number) => void;
  toggleSectionCollapsed: (id: string) => void;

  // Element CRUD & Reparenting
  addElement: (type: UIElementType, x: number, y: number, parentFrameId?: string) => string;
  createShapeAt: (type: UIElementType, x: number, y: number, width: number, height: number, parentId?: string) => string;
  dropComponentAt: (type: UIElementType, canvasX: number, canvasY: number) => string;
  // The deepest screen or container at a canvas point, and where its 0,0 is.
  parentAt: (x: number, y: number) => { id?: string; x: number; y: number };
  addPredefinedElement: (element: UIElement) => void;
  updateElement: (id: string, updates: Partial<UIElement>) => void;
  updateElementStyle: (id: string, styleUpdates: Partial<ElementStyle>) => void;
  updateElementState: (id: string, stateKey: 'hover' | 'pressed', updates: Partial<ElementStyle>) => void;
  clearElementState: (id: string, stateKey: 'hover' | 'pressed') => void;
  updateElementSemanticProps: (id: string, propUpdates: Partial<SemanticProperties>) => void;
  deleteElement: (id: string) => void;
  duplicateElement: (id: string) => void;
  toggleElementLock: (id: string) => void;
  toggleElementHidden: (id: string) => void;
  moveElement: (id: string, dx: number, dy: number) => void;
  updateElementPosition: (id: string, x: number, y: number) => void;
  reparentElement: (elementId: string, newParentId?: string, absCanvasX?: number, absCanvasY?: number) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  // One step at a time, among the things sharing its parent (Ctrl+] / Ctrl+[)
  bringForward: (id: string) => void;
  sendBackward: (id: string) => void;
  alignSelectedElements: (alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distributeH' | 'distributeV') => void;

  // Auto Layout
  toggleAutoLayout: (targetId: string) => void;
  updateAutoLayout: (targetId: string, updates: Partial<AutoLayoutSettings>) => void;
  groupSelectedIntoAutoLayout: () => void;

  // Master Components & Instances
  createMasterComponent: (elementId: string) => void;
  instantiateComponent: (masterId: string, x?: number, y?: number, parentId?: string) => string;
  detachInstance: (instanceId: string) => void;

  // Vector / Pen Tool Actions
  startVectorEditing: (elementId?: string, initialX?: number, initialY?: number) => void;
  setVectorTool: (tool: 'pen' | 'select' | 'bucket' | 'bend') => void;
  addVectorPoint: (x: number, y: number) => void;
  removeVectorPoint: (pointId: string) => void;
  // Fill (or, with null, empty) one region of the vector being edited.
  setVectorRegion: (key: string, color: string | null) => void;
  // Replace the points of the vector being edited (align, symmetrize, insert).
  setVectorData: (vd: VectorData) => void;
  vectorBucketColor: string;
  // A look shown while hovering a menu (a font, a weight) - drawn, never saved.
  stylePreview: { ids: string[]; style: Partial<ElementStyle> } | null;
  // Union / Subtract / Intersect / Exclude the selected shapes into a live
  // boolean group (or change the op of a selected boolean group).
  booleanSelection: (op: 'union' | 'subtract' | 'intersect' | 'exclude') => void;
  // Ctrl+E: the selected shapes / boolean groups as one plain vector.
  flattenSelection: () => void;
  // Ctrl+Alt+M: the bottom selected layer cuts the others to its shape (they
  // become a "Mask group"); on a mask or mask group, takes the mask off.
  maskSelection: () => void;
  // Double-click / Enter on a shape: its points, ready to edit (a rectangle,
  // circle, triangle or star becomes a vector first, as in Figma).
  editShapePoints: (id: string) => void;
  // The selected shapes become frames (things can go inside; Clip content on);
  // selected groups become frames as they are.
  convertToFrame: () => void;
  // Ctrl+G group / Ctrl+Alt+G frame the selection; Ctrl+Shift+G ungroup.
  wrapSelection: (as: 'group' | 'frame') => void;
  ungroupSelection: () => void;
  // A group's box made to fit what is in it again (its contents stay put).
  fitGroup: (id: string) => void;
  // Put an element into an auto-layout parent at a place in its row / column.
  moveToFlow: (id: string, parentId: string, index: number) => void;
  // Layers panel drag: into `parentId` (a screen, frame or group; undefined =
  // the canvas), before / after `refId` among its children or, without one,
  // in front of them all. They stay where they are on the canvas.
  moveLayers: (ids: string[], parentId: string | undefined, refId?: string, where?: 'before' | 'after') => void;
  updateVectorPoint: (pointId: string, updates: Partial<VectorPoint>) => void;
  closeVectorPath: () => void;
  fillVectorFace: (pointIds?: string[], color?: string) => void;
  toggleFaceFill: (faceId?: string) => void;
  finishVectorEditing: () => void;
  cancelVectorEditing: () => void;

  // Prototype Actions
  startWiring: (sourceElementId: string, sourceFrameId?: string) => void;
  updateWireMousePos: (x: number, y: number) => void;
  finishWiring: (targetFrameId: string) => void;
  cancelWiring: () => void;
  addInteraction: (elementId: string, interaction: PrototypeInteraction) => void;
  removeInteraction: (elementId: string, interactionId: string) => void;
  setStartingFrame: (frameId: string) => void;

  // Player Actions
  startPlaying: (startFrameId?: string) => void;
  stopPlaying: () => void;
  navigateInPlayer: (targetFrameId: string) => void;
  navigateBackInPlayer: () => void;
  openOverlayInPlayer: (overlay: { frameId?: string; elementId?: string; type: string }) => void;
  closeOverlayInPlayer: () => void;

  // Drag State Actions
  setDragState: (state: Partial<DragState>) => void;
  setSnapGuides: (guides: SnapGuide[]) => void;
  finishDrawingShape: (type: string, startX: number, startY: number, endX: number, endY: number) => void;

  // History & Storage
  pushHistory: () => void;
  pruneSelection: () => void;
  undo: () => void;
  redo: () => void;
  loadStarterProject: (projectId: string) => void;
  loadProjectFromData: (projectData: any) => void;
  exportProjectData: () => any;
  createNewProject: (name?: string, templateId?: string) => void;
  saveCurrentProject: (customName?: string) => void;
  saveAsFile: () => void;
  loadSavedProjectById: (id: string) => void;
  deleteSavedProjectById: (id: string) => void;
  refreshSavedProjectsList: () => void;

  // Design Variables (color/number tokens)
  addVariable: (name: string, type: 'color' | 'number', value: string | number) => string;
  updateVariable: (id: string, updates: Partial<DesignVariable>) => void;
  deleteVariable: (id: string) => void;
  bindStyleToVariable: (elementId: string, styleKey: 'fillColor' | 'textColor' | 'borderColor', variableId: string) => void;
  unbindStyleVariable: (elementId: string, styleKey: 'fillColor' | 'textColor' | 'borderColor') => void;

  // Canvas Comments
  addComment: (x: number, y: number, text: string) => string;
  addCommentReply: (commentId: string, text: string) => void;
  toggleCommentResolved: (commentId: string) => void;
  deleteComment: (commentId: string) => void;
  activeCommentId: string | null;
  setActiveCommentId: (id: string | null) => void;
}

// Zoom range, as Figma's: 2% out to 25,600% in, close enough to place single pixels.
export const ZOOM_MIN = 0.02, ZOOM_MAX = 256;

const STORAGE_KEY_SAVED_LIST = 'protojam_saved_projects_list';
const STORAGE_KEY_PROJECT_PREFIX = 'protojam_project_';

const getInitialSavedProjects = (): SavedProjectMeta[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SAVED_LIST);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error reading saved projects', e);
  }
  return [];
};

// On startup, resume whatever the user last saved instead of force-loading the
// ApexPay tutorial/demo project every time. First-run users (nothing saved yet)
// get a genuinely blank canvas — the demo is still available under Templates.
// The draft (see the bottom of this file): unsaved work from before a reload
// or a crash. It is always the newest state, so it wins over the last save.
const DRAFT_KEY = 'protojam-draft';
let initialSaved = true;
const getInitialProjectData = () => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (d?.data?.frames) {
      initialSaved = !!d.isSaved;
      const p = d.data;
      return {
        projectId: p.projectId || 'proj-blank', projectName: p.projectName || 'Untitled Project',
        frames: p.frames || [], sections: p.sections || [], elements: p.elements || [],
        prototypeFlows: p.prototypeFlows || [], variables: p.variables || [], comments: p.comments || [],
        guides: (p.guides || []) as RulerGuide[]
      };
    }
  } catch (e) {
    console.error('Could not read the draft', e);
  }
  try {
    const list = getInitialSavedProjects();
    if (list.length > 0) {
      const raw = localStorage.getItem(`${STORAGE_KEY_PROJECT_PREFIX}${list[0].id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          projectId: parsed.projectId || list[0].id,
          projectName: parsed.projectName || list[0].name,
          frames: parsed.frames || [],
          sections: parsed.sections || [],
          elements: parsed.elements || [],
          prototypeFlows: parsed.prototypeFlows || [],
          variables: parsed.variables || [],
          comments: parsed.comments || []
        };
      }
    }
  } catch (e) {
    console.error('Error resuming last saved project on startup', e);
  }
  return {
    projectId: 'proj-blank',
    projectName: 'Untitled Project',
    frames: [] as DeviceFrame[],
    sections: [] as SectionFrame[],
    elements: [] as UIElement[],
    prototypeFlows: [] as PrototypeFlow[],
    variables: [] as DesignVariable[],
    comments: [] as CanvasComment[]
  };
};

const initialProject = getInitialProjectData();

// Keep the arrangement things are in, as Figma does when they get auto layout:
// side by side becomes a row, one above another a column, with the gap that
// was between them.
const arrangementOf = (abs: { x: number; y: number; w: number; h: number }[]) => {
  const x0 = Math.min(...abs.map(a => a.x)), y0 = Math.min(...abs.map(a => a.y));
  const across = Math.max(...abs.map(a => a.x + a.w)) - x0 >= Math.max(...abs.map(a => a.y + a.h)) - y0;
  const order = abs.map((a, i) => ({ ...a, i })).sort((p, q) => across ? p.x - q.x : p.y - q.y);
  const gaps = order.slice(1).map((a, k) => across ? a.x - (order[k].x + order[k].w) : a.y - (order[k].y + order[k].h));
  return { across, order, gap: Math.max(0, Math.round(gaps.reduce((t, g) => t + g, 0) / (gaps.length || 1))) };
};

export const useProjectStore = create<ProjectState>((set, get) => ({
  projectId: initialProject.projectId,
  projectName: initialProject.projectName,
  isSaved: initialSaved,
  lastSavedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  activeProjectId: initialProject.projectId,
  editorMode: 'design',
  isProjectMenuOpen: false,
  savedProjects: getInitialSavedProjects(),

  isLeftSidebarOpen: true,
  isRightSidebarOpen: true,

  frames: initialProject.frames,
  sections: initialProject.sections,
  elements: initialProject.elements,
  prototypeFlows: initialProject.prototypeFlows,
  variables: initialProject.variables,
  comments: initialProject.comments,
  activeCommentId: null,

  selectedFrameIds: [],
  selectedSectionIds: [],
  selectedElementIds: [],
  selectedVectorPointIds: [],
  hoveredElementId: null,
  hoveredFrameId: null,
  activeTool: 'select',
  viewport: { x: 100, y: 50, zoom: 0.85 },
  canvasSettings: {
    gridType: 'dots',
    gridSize: 24,
    snapToGrid: true,
    snapToObjects: true,
    showRulers: true,
    showMinimap: true,
    showFlowWires: false,
    theme: 'dark'
  },
  dragState: {
    isDragging: false,
    type: 'canvas',
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0
  },
  snapGuides: [],
  guides: ('guides' in initialProject ? initialProject.guides : []) as RulerGuide[],
  addGuide: (axis, pos) => {
    const id = `guide-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    set((state) => ({ guides: [...state.guides, { id, axis, pos: Math.round(pos) }], isSaved: false }));
    return id;
  },
  moveGuide: (id, pos) => set((state) => ({
    guides: state.guides.map(g => g.id === id ? { ...g, pos: Math.round(pos) } : g), isSaved: false
  })),
  removeGuide: (id) => set((state) => ({ guides: state.guides.filter(g => g.id !== id), isSaved: false })),

  // Vector editing
  isVectorEditing: false,
  editingVectorId: null,
  vectorTool: 'pen',
  activeVectorData: null,
  vectorOriginal: null,
  vectorBucketColor: '#31C3F3',
  stylePreview: null,

  // Inline text
  inlineEditingElementId: null,
  editingFill: null,

  isWiring: false,
  wireSourceElementId: null,
  wireSourceFrameId: null,
  wireMousePos: null,

  isPlaying: false,
  currentPlayingFrameId: initialProject.frames.find((f: DeviceFrame) => f.isStartingFrame)?.id ?? initialProject.frames[0]?.id ?? null,
  activeOverlays: [],
  prototypeNavigationHistory: initialProject.frames[0] ? [initialProject.frames[0].id] : [],

  history: [
    {
      frames: JSON.parse(JSON.stringify(initialProject.frames)),
      sections: JSON.parse(JSON.stringify(initialProject.sections)),
      elements: JSON.parse(JSON.stringify(initialProject.elements))
    }
  ],
  historyIndex: 0,

  setProjectName: (name) => set({ projectName: name, isSaved: false }),
  setEditorMode: (mode) => set((state) => ({
    editorMode: mode,
    canvasSettings: {
      ...state.canvasSettings,
      showFlowWires: mode === 'prototype'
    }
  })),

  toggleLeftSidebar: () => set((state) => ({ isLeftSidebarOpen: !state.isLeftSidebarOpen })),
  toggleRightSidebar: () => set((state) => ({ isRightSidebarOpen: !state.isRightSidebarOpen })),
  toggleProjectMenu: () => set((state) => ({ isProjectMenuOpen: !state.isProjectMenuOpen })),
  openProjectMenu: () => {
    get().refreshSavedProjectsList();
    set({ isProjectMenuOpen: true });
  },
  closeProjectMenu: () => set({ isProjectMenuOpen: false }),

  setActiveTool: (tool) => {
    if (tool === 'pen' && !get().isVectorEditing) {
      get().startVectorEditing();
      return;
    }
    set({ activeTool: tool });
  },

  setViewport: (transform) => set((state) => ({ viewport: { ...state.viewport, ...transform } })),
  setZoom: (zoom) => set((state) => ({ viewport: { ...state.viewport, zoom: Math.min(Math.max(zoom, ZOOM_MIN), ZOOM_MAX) } })),
  panBy: (dx, dy) => set((state) => ({ viewport: { ...state.viewport, x: state.viewport.x + dx, y: state.viewport.y + dy } })),
  resetZoom: () => set((state) => ({ viewport: { ...state.viewport, zoom: 1 } })),
  zoomToFit: () => {
    const { frames, sections, elements } = get();
    const allItems = [
      ...frames.map(f => ({ x: f.x, y: f.y, width: f.width, height: f.height })),
      ...sections.map(s => ({ x: s.x, y: s.y, width: s.width, height: s.height })),
      ...elements.filter(e => !e.parentId).map(e => ({ x: Number(e.style.x), y: Number(e.style.y), width: Number(e.style.width), height: Number(e.style.height) }))
    ];

    if (allItems.length === 0) {
      set({ viewport: { x: 100, y: 100, zoom: 1 } });
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    allItems.forEach(f => {
      minX = Math.min(minX, f.x);
      minY = Math.min(minY, f.y);
      maxX = Math.max(maxX, f.x + f.width);
      maxY = Math.max(maxY, f.y + f.height);
    });

    const totalW = maxX - minX + 240;
    const totalH = maxY - minY + 240;
    const availW = window.innerWidth - (get().isLeftSidebarOpen ? 300 : 40) - (get().isRightSidebarOpen ? 340 : 40);
    const availH = window.innerHeight - 120;
    const zoom = Math.min(Math.max(Math.min(availW / totalW, availH / totalH), 0.15), 1.2);
    const x = (availW - totalW * zoom) / 2 + (get().isLeftSidebarOpen ? 300 : 40) - minX * zoom;
    const y = (availH - totalH * zoom) / 2 + 70 - minY * zoom;
    set({ viewport: { x, y, zoom } });
  },

  updateCanvasSettings: (settings) => set((state) => ({
    canvasSettings: { ...state.canvasSettings, ...settings }
  })),

  selectElement: (id, multi = false) => set((state) => ({
    selectedElementIds: multi 
      ? state.selectedElementIds.includes(id) 
        ? state.selectedElementIds.filter(i => i !== id) 
        : [...state.selectedElementIds, id]
      : [id],
    selectedFrameIds: [],
    selectedSectionIds: []
  })),

  selectFrame: (id, multi = false) => set((state) => ({
    selectedFrameIds: multi 
      ? state.selectedFrameIds.includes(id) 
        ? state.selectedFrameIds.filter(i => i !== id) 
        : [...state.selectedFrameIds, id]
      : [id],
    selectedElementIds: [],
    selectedSectionIds: []
  })),

  selectSection: (id, multi = false) => set((state) => ({
    selectedSectionIds: multi
      ? state.selectedSectionIds.includes(id)
        ? state.selectedSectionIds.filter(i => i !== id)
        : [...state.selectedSectionIds, id]
      : [id],
    selectedFrameIds: [],
    selectedElementIds: []
  })),

  selectVectorPoint: (id, multi = false) => set((state) => ({
    selectedVectorPointIds: multi
      ? state.selectedVectorPointIds.includes(id)
        ? state.selectedVectorPointIds.filter(i => i !== id)
        : [...state.selectedVectorPointIds, id]
      : [id]
  })),

  clearSelection: () => set({ selectedElementIds: [], selectedFrameIds: [], selectedSectionIds: [], selectedVectorPointIds: [] }),
  setSelection: (elementIds, frameIds = []) => set({
    selectedElementIds: elementIds, selectedFrameIds: frameIds,
    selectedSectionIds: [], selectedVectorPointIds: []
  }),
  pasteElements: (pasted) => {
    if (!pasted.length) return;
    const { pushHistory } = get();
    set((state) => {
      const ids = new Map(pasted.map((el, i) => [el.id, `el-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 5)}`]));
      const fresh = pasted.map((el) => ({
        ...JSON.parse(JSON.stringify(el)),
        id: ids.get(el.id)!,
        // what was inside a copied container stays inside the copy
        parentId: el.parentId && ids.has(el.parentId) ? ids.get(el.parentId) : el.parentId,
        interactions: []                       // a copy does not inherit navigation wiring
      })) as UIElement[];
      const frames = state.frames.map(f => {
        const add = fresh.filter(el => el.parentId === f.id).map(el => el.id);
        return add.length ? { ...f, elementIds: [...f.elementIds, ...add] } : f;
      });
      return {
        elements: [...state.elements, ...fresh],
        frames,
        selectedElementIds: fresh.filter(el => !ids.has(pasted.find(p => ids.get(p.id) === el.id)?.parentId || '')).map(el => el.id),
        selectedFrameIds: []
      };
    });
    pushHistory();
  },
  setHoveredElement: (id) => set({ hoveredElementId: id }),
  setHoveredFrame: (id) => set({ hoveredFrameId: id }),
  setInlineEditingElementId: (id) => set({ inlineEditingElementId: id }),
  setEditingFill: (f) => set({ editingFill: f }),

  // Frame Actions
  addFrame: (preset, x, y) => {
    const { frames, pushHistory } = get();
    const id = `frame-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const posX = x ?? (frames.length > 0 ? frames[frames.length - 1].x + frames[frames.length - 1].width + 120 : 100);
    const posY = y ?? 100;

    const newFrame: DeviceFrame = {
      id,
      name: `${preset.name} ${frames.length + 1}`,
      // only phones, tablets, desktops and watches get device chrome
      deviceType: preset.category === 'laptop' ? 'desktop'
        : (['mobile', 'tablet', 'desktop', 'watch'] as string[]).includes(preset.category) ? preset.category as DeviceFrame['deviceType'] : 'custom',
      presetName: preset.name,
      x: posX,
      y: posY,
      width: preset.width,
      height: preset.height,
      orientation: 'portrait',
      backgroundColor: '#141413',
      showDeviceMockupBezel: true,
      elementIds: [],
      isStartingFrame: frames.length === 0,
      locked: false,
      hidden: false,
      collapsed: true,
      clipContent: true
    };

    set((state) => ({
      frames: [...state.frames, newFrame],
      selectedFrameIds: [id],
      selectedElementIds: [],
      selectedSectionIds: [],
      isSaved: false
    }));
    pushHistory();
    return id;
  },

  addCustomFrame: (x, y, width, height, name) => {
    const { frames, pushHistory } = get();
    const id = `frame-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newFrame: DeviceFrame = {
      id,
      name: name || `Custom Frame ${frames.length + 1}`,
      deviceType: 'custom',
      presetName: 'Custom Frame',
      x,
      y,
      width: Math.max(width, 100),
      height: Math.max(height, 100),
      orientation: width > height ? 'landscape' : 'portrait',
      backgroundColor: '#141413',
      showDeviceMockupBezel: false,
      elementIds: [],
      isStartingFrame: frames.length === 0,
      locked: false,
      hidden: false,
      collapsed: true,
      clipContent: true
    };

    set((state) => ({
      frames: [...state.frames, newFrame],
      selectedFrameIds: [id],
      selectedElementIds: [],
      selectedSectionIds: [],
      activeTool: 'select',
      isSaved: false
    }));
    pushHistory();
    return id;
  },

  updateFrame: (id, updates) => {
    // Dimensions & position always stay whole numbers; every other field
    // (colors, autoLayout, etc.) passes through untouched.
    const rounded = { ...updates };
    (['x', 'y', 'width', 'height'] as const).forEach(key => {
      if (typeof rounded[key] === 'number') rounded[key] = Math.round(rounded[key] as number);
    });
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, ...rounded } : f),
      isSaved: false
    }));
  },

  updateFrameDimensions: (id, width, height) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id
        ? { ...f, width: Math.round(width), height: Math.round(height) }
        : f),
      isSaved: false
    }));
  },

  deleteFrame: (id) => {
    const { pushHistory } = get();
    set((state) => {
      const frameToDelete = state.frames.find(f => f.id === id);
      const childIds = frameToDelete?.elementIds || [];
      return {
        frames: state.frames.filter(f => f.id !== id),
        elements: state.elements.filter(el => !childIds.includes(el.id) && el.parentId !== id),
        selectedFrameIds: state.selectedFrameIds.filter(i => i !== id),
        isSaved: false
      };
    });
    pushHistory();
  },

  duplicateFrame: (id) => {
    const { frames, elements, pushHistory } = get();
    const frame = frames.find(f => f.id === id);
    if (!frame) return;

    const newFrameId = `frame-${Date.now()}`;
    const clonedElements: UIElement[] = [];
    const newElementIds: string[] = [];

    frame.elementIds.forEach((elId) => {
      const el = elements.find(e => e.id === elId);
      if (el) {
        const newElId = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        clonedElements.push({
          ...JSON.parse(JSON.stringify(el)),
          id: newElId,
          parentId: newFrameId
        });
        newElementIds.push(newElId);
      }
    });

    const newFrame: DeviceFrame = {
      ...JSON.parse(JSON.stringify(frame)),
      id: newFrameId,
      name: `${frame.name} (Copy)`,
      x: frame.x + frame.width + 80,
      elementIds: newElementIds,
      isStartingFrame: false
    };

    set((state) => ({
      frames: [...state.frames, newFrame],
      elements: [...state.elements, ...clonedElements],
      selectedFrameIds: [newFrameId],
      selectedElementIds: [],
      isSaved: false
    }));
    pushHistory();
  },

  toggleFrameOrientation: (id) => {
    const { pushHistory } = get();
    set((state) => ({
      frames: state.frames.map(f => {
        if (f.id === id) {
          const nextOri = f.orientation === 'portrait' ? 'landscape' : 'portrait';
          return {
            ...f,
            orientation: nextOri,
            width: f.height,
            height: f.width
          };
        }
        return f;
      }),
      isSaved: false
    }));
    pushHistory();
  },

  toggleFrameLock: (id) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, locked: !f.locked } : f)
    }));
  },

  toggleFrameHidden: (id) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, hidden: !f.hidden } : f)
    }));
  },

  toggleFrameCollapsed: (id) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, collapsed: !f.collapsed } : f)
    }));
  },

  toggleSectionCollapsed: (id) => {
    set((state) => ({
      sections: state.sections.map(s => s.id === id ? { ...s, collapsed: !s.collapsed } : s)
    }));
  },

  moveFrame: (id, dx, dy) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, x: Math.round(f.x + dx), y: Math.round(f.y + dy) } : f),
      isSaved: false
    }));
  },

  updateFramePosition: (id, x, y) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === id ? { ...f, x: Math.round(x), y: Math.round(y) } : f),
      isSaved: false
    }));
  },

  // Section Actions
  addSection: (x, y, width = 800, height = 700, name) => {
    const { sections, pushHistory } = get();
    const id = `section-${Date.now()}`;
    const newSection: SectionFrame = {
      id,
      name: name || `Section ${sections.length + 1}`,
      x,
      y,
      width,
      height,
      backgroundColor: 'rgba(235, 235, 236, 0.03)',
      frameIds: [],
      elementIds: [],
      locked: false,
      hidden: false,
      collapsed: true
    };

    set((state) => ({
      sections: [...state.sections, newSection],
      selectedSectionIds: [id],
      selectedFrameIds: [],
      selectedElementIds: [],
      activeTool: 'select',
      isSaved: false
    }));
    pushHistory();
    return id;
  },

  updateSection: (id, updates) => {
    set((state) => ({
      sections: state.sections.map(s => s.id === id ? { ...s, ...updates } : s),
      isSaved: false
    }));
  },

  deleteSection: (id) => {
    const { pushHistory } = get();
    set((state) => ({
      sections: state.sections.filter(s => s.id !== id),
      selectedSectionIds: state.selectedSectionIds.filter(i => i !== id),
      isSaved: false
    }));
    pushHistory();
  },

  moveSection: (id, dx, dy) => {
    const { sections, frames } = get();
    const sec = sections.find(s => s.id === id);
    if (!sec) return;

    // Move section along with nested frames
    set((state) => ({
      sections: state.sections.map(s => s.id === id ? { ...s, x: Math.round(s.x + dx), y: Math.round(s.y + dy) } : s),
      frames: state.frames.map(f => sec.frameIds.includes(f.id) ? { ...f, x: Math.round(f.x + dx), y: Math.round(f.y + dy) } : f),
      isSaved: false
    }));
  },

  // Element Actions
  addElement: (type, x, y, parentFrameId) => {
    const { pushHistory } = get();
    const id = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    
    const template = COMPONENT_TEMPLATES.find(t => t.type === type) || COMPONENT_TEMPLATES[0];
    const newElement = template.createDefaultElement(id, x, y, parentFrameId);

    // A single click (no drag) places text/heading at its natural content size,
    // hugging whatever gets typed. Dragging to a specific size (createShapeAt)
    // is the only way to get a fixed box — see the autoSize:false there.
    if (type === 'text' || type === 'heading') {
      newElement.style.autoSize = true;
    }

    set((state) => {
      let updatedFrames = state.frames;
      if (parentFrameId && state.frames.some(f => f.id === parentFrameId)) {
        updatedFrames = state.frames.map(f =>
          f.id === parentFrameId
            ? { ...f, elementIds: [...f.elementIds, id] }
            : f
        );
      }
      return {
        elements: [...state.elements, newElement],
        frames: updatedFrames,
        selectedElementIds: [id],
        selectedFrameIds: [],
        selectedSectionIds: [],
        activeTool: 'select',
        isSaved: false
      };
    });
    pushHistory();
    return id;
  },

  createShapeAt: (type, x, y, width, height, parentId) => {
    const { pushHistory } = get();
    const id = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    
    const template = COMPONENT_TEMPLATES.find(t => t.type === type) || COMPONENT_TEMPLATES[0];
    const defaultEl = template.createDefaultElement(id, x, y, parentId);

    defaultEl.style.width = width;
    defaultEl.style.height = height;
    // Dragging to a specific size means the box should stay fixed at that size
    // even as content grows — the opposite of the auto-hug single-click default.
    if (type === 'text' || type === 'heading') {
      defaultEl.style.autoSize = false;
    }

    set((state) => {
      let updatedFrames = state.frames;
      if (parentId) {
        updatedFrames = state.frames.map(f =>
          f.id === parentId
            ? { ...f, elementIds: [...f.elementIds, id] }
            : f
        );
      }
      return {
        elements: [...state.elements, defaultEl],
        frames: updatedFrames,
        selectedElementIds: [id],
        selectedFrameIds: [],
        selectedSectionIds: [],
        activeTool: 'select',
        isSaved: false
      };
    });
    pushHistory();
    return id;
  },

  dropComponentAt: (type, canvasX, canvasY) => {
    const p = get().parentAt(canvasX, canvasY);
    return get().addElement(type, Math.round(canvasX - p.x), Math.round(canvasY - p.y), p.id);
  },

  parentAt: (x, y) => {
    const { elements, frames } = get();
    const inside = (b: { x: number; y: number; w: number; h: number }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const c = elements
      .filter(e => takesDrops(e) && !e.hidden && inside(absBoxOf(e, elements, frames)))
      .sort((a, b) => chainOf(b.id, elements).length - chainOf(a.id, elements).length)[0];
    if (c) { const o = originOf(c.id, elements, frames); return { id: c.id, x: o.x, y: o.y }; }
    const f = frames.find(fr => !fr.hidden && !fr.isGroup && inside({ x: fr.x, y: fr.y, w: fr.width, h: fr.height }));
    return f ? { id: f.id, x: f.x, y: f.y } : { x: 0, y: 0 };
  },

  addPredefinedElement: (element) => {
    const { pushHistory } = get();
    set((state) => {
      let updatedFrames = state.frames;
      if (element.parentId) {
        updatedFrames = state.frames.map(f => 
          f.id === element.parentId 
            ? { ...f, elementIds: [...f.elementIds, element.id] }
            : f
        );
      }
      return {
        elements: [...state.elements, element],
        frames: updatedFrames,
        selectedElementIds: [element.id],
        isSaved: false
      };
    });
    pushHistory();
  },

  updateElement: (id, updates) => {
    set((state) => ({
      elements: state.elements.map(el => el.id === id ? { ...el, ...updates } : el),
      isSaved: false
    }));
  },

  updateElementStyle: (id, styleUpdates) => {
    // Dimensions & position always stay whole numbers; every other style
    // field (opacity, gap, fontSize, etc.) keeps its decimal precision.
    const rounded = { ...styleUpdates };
    (['x', 'y', 'width', 'height'] as const).forEach(key => {
      if (typeof rounded[key] === 'number') rounded[key] = Math.round(rounded[key] as number);
    });
    set((state) => ({
      elements: state.elements.map(el =>
        el.id === id
          ? { ...el, style: { ...el.style, ...rounded } }
          : el
      ),
      isSaved: false
    }));
  },

  updateElementState: (id, stateKey, updates) => {
    set((state) => ({
      elements: state.elements.map(el => {
        if (el.id !== id) return el;
        const nextStateStyle = { ...el.states?.[stateKey], ...updates };
        return { ...el, states: { ...el.states, [stateKey]: nextStateStyle } };
      }),
      isSaved: false
    }));
  },

  clearElementState: (id, stateKey) => {
    set((state) => ({
      elements: state.elements.map(el => {
        if (el.id !== id || !el.states) return el;
        const { [stateKey]: _removed, ...rest } = el.states;
        return { ...el, states: rest };
      }),
      isSaved: false
    }));
  },

  updateElementSemanticProps: (id, propUpdates) => {
    set((state) => ({
      elements: state.elements.map(el => 
        el.id === id 
          ? { ...el, semanticProps: { ...el.semanticProps, ...propUpdates } }
          : el
      ),
      isSaved: false
    }));
  },

  deleteElement: (id) => {
    const { pushHistory } = get();
    set((state) => {
      // a container goes with everything inside it
      const gone = new Set(subtreeIds(id, state.elements));
      return {
      elements: state.elements.filter(el => !gone.has(el.id)),
      frames: state.frames.map(f => ({
        ...f,
        elementIds: f.elementIds.filter(elId => !gone.has(elId))
      })),
      selectedElementIds: state.selectedElementIds.filter(i => !gone.has(i)),
      isSaved: false
      };
    });
    pushHistory();
  },

  duplicateElement: (id) => {
    const { elements, pushHistory } = get();
    const el = elements.find(e => e.id === id);
    if (!el) return;
    // the element and everything inside it, with fresh ids
    const ids = subtreeIds(id, elements);
    const fresh = new Map(ids.map((old, i) => [old, `el-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 5)}`]));
    const copies: UIElement[] = ids.map(old => {
      const src = elements.find(e => e.id === old)!;
      const c: UIElement = JSON.parse(JSON.stringify(src));
      c.id = fresh.get(old)!;
      if (old === id) {
        c.name = `${el.name} (Copy)`;
        // beside it, unless its parent lays it out
        if (!flowsChildren(el.parentId, elements, get().frames)) c.style = { ...c.style, x: Number(el.style.x) + 20, y: Number(el.style.y) + 20 };
      } else c.parentId = fresh.get(src.parentId!) ?? src.parentId;
      return c;
    });
    const newId = fresh.get(id)!;

    set((state) => {
      // right after the original, so it lands next to it in a row / column
      const at = state.elements.findIndex(e => e.id === ids[ids.length - 1]);
      const next = [...state.elements];
      next.splice(Math.max(at, state.elements.findIndex(e => e.id === id)) + 1, 0, ...copies);
      return {
        elements: next,
        frames: el.parentId ? state.frames.map(f => f.id === el.parentId ? { ...f, elementIds: [...f.elementIds, newId] } : f) : state.frames,
        selectedElementIds: [newId],
        isSaved: false
      };
    });
    pushHistory();
  },

  toggleElementLock: (id) => {
    set((state) => ({
      elements: state.elements.map(el => el.id === id ? { ...el, locked: !el.locked } : el)
    }));
  },

  toggleElementHidden: (id) => {
    set((state) => ({
      elements: state.elements.map(el => el.id === id ? { ...el, hidden: !el.hidden } : el)
    }));
  },

  moveElement: (id, dx, dy) => {
    set((state) => ({
      elements: state.elements.map(el => {
        if (el.id === id) {
          return {
            ...el,
            style: {
              ...el.style,
              x: Math.round(Number(el.style.x) + dx),
              y: Math.round(Number(el.style.y) + dy)
            }
          };
        }
        return el;
      }),
      isSaved: false
    }));
  },

  updateElementPosition: (id, x, y) => {
    set((state) => ({
      elements: state.elements.map(el => {
        if (el.id === id) {
          return {
            ...el,
            style: {
              ...el.style,
              x: Math.round(x),
              y: Math.round(y)
            }
          };
        }
        return el;
      }),
      isSaved: false
    }));
  },

  // Reparent element when dragged into or out of a Frame
  reparentElement: (elementId, newParentId, absCanvasX, absCanvasY) => {
    const { elements, frames, pushHistory } = get();
    const el = elements.find(e => e.id === elementId);
    if (!el) return;

    const oldParentId = el.parentId;
    if (oldParentId === newParentId) return;

    let targetX = absCanvasX ?? Number(el.style.x);
    let targetY = absCanvasY ?? Number(el.style.y);

    if (newParentId) {
      const o = originOf(newParentId, elements, frames);
      targetX = targetX - o.x;
      targetY = targetY - o.y;
    }

    set((state) => {
      const updatedFrames = state.frames.map(f => {
        if (f.id === oldParentId) {
          return { ...f, elementIds: f.elementIds.filter(id => id !== elementId) };
        }
        if (f.id === newParentId) {
          return { ...f, elementIds: [...f.elementIds, elementId] };
        }
        return f;
      });

      const updatedElements = state.elements.map(e => {
        if (e.id === elementId) {
          return {
            ...e,
            parentId: newParentId,
            style: {
              ...e.style,
              x: Math.round(targetX),
              y: Math.round(targetY)
            }
          };
        }
        return e;
      });

      return {
        frames: updatedFrames,
        elements: updatedElements,
        isSaved: false
      };
    });
    pushHistory();
  },

  bringToFront: (id) => {
    set((state) => {
      const idx = state.elements.findIndex(e => e.id === id);
      if (idx === -1) return state;
      const el = state.elements[idx];
      const rest = state.elements.filter(e => e.id !== id);
      return { elements: [...rest, el], isSaved: false };
    });
  },

  bringForward: (id) => {
    set((state) => {
      const idx = state.elements.findIndex(e => e.id === id);
      if (idx === -1) return state;
      const el = state.elements[idx];
      // the next thing above it in the same parent - that is what it passes
      let j = idx + 1;
      while (j < state.elements.length && state.elements[j].parentId !== el.parentId) j++;
      if (j >= state.elements.length) return state;          // already on top
      const out = state.elements.filter(e => e.id !== id);
      out.splice(j, 0, el);                                  // just after it
      return { elements: out, isSaved: false };
    });
    get().pushHistory();
  },

  sendBackward: (id) => {
    set((state) => {
      const idx = state.elements.findIndex(e => e.id === id);
      if (idx === -1) return state;
      const el = state.elements[idx];
      let j = idx - 1;
      while (j >= 0 && state.elements[j].parentId !== el.parentId) j--;
      if (j < 0) return state;                               // already at the back
      const out = state.elements.filter(e => e.id !== id);
      out.splice(j, 0, el);                                  // just before it
      return { elements: out, isSaved: false };
    });
    get().pushHistory();
  },

  sendToBack: (id) => {
    set((state) => {
      const idx = state.elements.findIndex(e => e.id === id);
      if (idx === -1) return state;
      const el = state.elements[idx];
      const rest = state.elements.filter(e => e.id !== id);
      return { elements: [el, ...rest], isSaved: false };
    });
  },

  alignSelectedElements: (alignment) => {
    const { elements, frames, selectedElementIds, pushHistory } = get();
    // things placed by their parent's auto layout can't be moved by hand
    const selected = elements.filter(e => selectedElementIds.includes(e.id) && !inFlow(e, elements, frames));
    if (!selected.length) return;

    let minX: number, maxX: number, minY: number, maxY: number;
    if (selected.length === 1) {
      // One thing on its own lines up inside its parent (the frame or box it's in), as in Figma.
      const pid = selected[0].parentId;
      const parent = pid ? (frames.find(f => f.id === pid) ?? elements.find(e => e.id === pid)) : undefined;
      if (!parent) return;
      const pw = Number('style' in parent ? parent.style.width : parent.width);
      const ph = Number('style' in parent ? parent.style.height : parent.height);
      [minX, maxX, minY, maxY] = [0, pw, 0, ph];
    } else {
      minX = Math.min(...selected.map(e => Number(e.style.x)));
      maxX = Math.max(...selected.map(e => Number(e.style.x) + Number(e.style.width)));
      minY = Math.min(...selected.map(e => Number(e.style.y)));
      maxY = Math.max(...selected.map(e => Number(e.style.y) + Number(e.style.height)));
    }
    const ids = new Set(selected.map(e => e.id));

    set((state) => ({
      elements: state.elements.map(el => {
        if (!ids.has(el.id)) return el;
        const w = Number(el.style.width);
        const h = Number(el.style.height);
        let newX = Number(el.style.x);
        let newY = Number(el.style.y);

        if (alignment === 'left') newX = minX;
        if (alignment === 'right') newX = maxX - w;
        if (alignment === 'center') newX = minX + (maxX - minX) / 2 - w / 2;
        if (alignment === 'top') newY = minY;
        if (alignment === 'bottom') newY = maxY - h;
        if (alignment === 'middle') newY = minY + (maxY - minY) / 2 - h / 2;

        return { ...el, style: { ...el.style, x: newX, y: newY } };
      }),
      isSaved: false
    }));
    pushHistory();
  },

  // Auto-Layout Actions
  toggleAutoLayout: (targetId) => {
    const { frames, elements, pushHistory, viewport } = get();
    const frame = frames.find(f => f.id === targetId);
    const el = elements.find(e => e.id === targetId);
    const cur = frame ? frame.autoLayout : el?.style.autoLayout;
    const on = !cur?.enabled;
    const kids = elements.filter(e => e.parentId === targetId && !e.hidden && !e.style.absolutePosition);
    const boxOf = (k: UIElement): Box => ({ x: Number(k.style.x) || 0, y: Number(k.style.y) || 0, w: Number(k.style.width) || 0, h: Number(k.style.height) || 0 });

    // Switching on over things already inside: the layout is read off where
    // they stand - direction (a row, a column or a grid), gaps, how they line
    // up, the padding round them - so nothing moves (as in Figma).
    let settings: AutoLayoutSettings;
    let order: string[] | null = null;
    if (on && kids.length && (frame || el?.type === 'container')) {
      const boxes = kids.map(boxOf);
      const inf = inferLayout(boxes);
      const w = frame ? frame.width : Number(el!.style.width) || 0, h = frame ? frame.height : Number(el!.style.height) || 0;
      settings = {
        enabled: true, direction: inf.direction, gap: inf.gap, align: inf.align, alignCross: inf.alignCross,
        ...(inf.columns ? { columns: inf.columns, rowGap: inf.rowGap } : {}), ...(inf.wrap ? { wrap: true } : {}),
        // a group fits round its contents: no room to keep
        padding: el?.style.isGroup ? { top: 0, right: 0, bottom: 0, left: 0 } : paddingAround(boxes, w, h),
        // a screen keeps its size; a frame hugs what is in it
        sizingH: frame ? 'fixed' : 'hug', sizingV: frame ? 'fixed' : 'hug'
      };
      order = inf.order.map(i => kids[i].id);
    } else if (on) {
      settings = frame
        ? { enabled: true, direction: cur?.direction || 'vertical', gap: cur?.gap ?? 16, padding: cur?.padding || { top: 16, right: 16, bottom: 16, left: 16 },
            align: cur?.align || 'start', sizingH: cur?.sizingH || 'fixed', sizingV: cur?.sizingV || 'hug' }
        : { enabled: true, direction: cur?.direction || 'horizontal', gap: cur?.gap ?? 12, padding: cur?.padding || { top: 12, right: 12, bottom: 12, left: 12 },
            align: cur?.align || 'center', sizingH: cur?.sizingH || 'hug', sizingV: cur?.sizingV || 'hug' };
    } else {
      settings = { ...cur!, enabled: false };
    }

    // Switching off: each thing stays where the layout drew it.
    const drawn = new Map<string, { x: number; y: number }>();
    if (!on && typeof document !== 'undefined') {
      const host = document.querySelector(`[data-frame-body="${targetId}"]`) || document.querySelector(`[data-el-id="${targetId}"]`);
      const hr = host?.getBoundingClientRect(), z = viewport.zoom || 1;
      if (hr) for (const k of kids) {
        const r = document.querySelector(`[data-el-id="${k.id}"]`)?.getBoundingClientRect();
        if (r) drawn.set(k.id, { x: Math.round((r.left - hr.left) / z), y: Math.round((r.top - hr.top) / z) });
      }
    }

    set((state) => {
      let els = state.elements;
      if (order) {
        // children flow in layer order: put them in the order they stand in
        const queue = [...order];
        const byId = new Map(els.map(e => [e.id, e]));
        const set_ = new Set(order);
        els = els.map(e => (set_.has(e.id) ? byId.get(queue.shift()!)! : e));
      }
      els = els.map(e => {
        if (e.id === targetId) {
          const wasGroup = e.style.isGroup && on;
          return { ...e, ...(wasGroup && e.name === 'Group' ? { name: 'Frame' } : {}),
                   style: { ...e.style, ...(wasGroup ? { isGroup: undefined } : {}), autoLayout: settings } };
        }
        const at = drawn.get(e.id);
        return at ? { ...e, style: { ...e.style, x: at.x, y: at.y } } : e;
      });
      return {
        elements: els,
        frames: frame ? state.frames.map(f => (f.id === targetId ? { ...f, autoLayout: settings } : f)) : state.frames,
        isSaved: false
      };
    });
    pushHistory();
  },

  updateAutoLayout: (targetId, updates) => {
    set((state) => ({
      frames: state.frames.map(f => f.id === targetId && f.autoLayout ? { ...f, autoLayout: { ...f.autoLayout, ...updates } } : f),
      elements: state.elements.map(e => e.id === targetId && e.style.autoLayout ? { ...e, style: { ...e.style, autoLayout: { ...e.style.autoLayout, ...updates } } } : e),
      isSaved: false
    }));
  },

  groupSelectedIntoAutoLayout: () => {
    const { elements, frames, selectedElementIds, pushHistory } = get();
    if (!selectedElementIds.length) return;

    // in layer order, bottom first
    const selected = elements.filter(e => selectedElementIds.includes(e.id));
    const parentId = selected[0].parentId;
    const abs = selected.map(e => absBoxOf(e, elements, frames));

    // Text (and anything else) sitting on a rectangle: the rectangle becomes
    // the frame itself - its fill, corners, strokes, effects - and the room
    // round the rest becomes padding, as Figma does.
    const under = selected[0];
    const bg = selected.length > 1 && (under.type === 'rectangle' || (under.type === 'container' && !elements.some(c => c.parentId === under.id))) &&
      abs.every((b, i) => i === 0 || inside(b, abs[0])) ? under : null;
    const items = bg ? selected.slice(1) : selected;
    const boxes = bg ? abs.slice(1) : abs;
    const fb = bg ? abs[0] : (() => {
      const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
      return { x: x0, y: y0, w: Math.max(...boxes.map(b => b.x + b.w)) - x0, h: Math.max(...boxes.map(b => b.y + b.h)) - y0 };
    })();
    const rel = boxes.map(b => ({ x: b.x - fb.x, y: b.y - fb.y, w: b.w, h: b.h }));
    const inf = inferLayout(rel);
    const padding = bg ? paddingAround(rel, fb.w, fb.h) : { top: 0, right: 0, bottom: 0, left: 0 };

    // the new frame goes where they are, in the parent they share (or, when
    // they come from different places, the first one's)
    const o = originOf(parentId, elements, frames);
    const id = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const look: Partial<ElementStyle> = { fillColor: 'transparent' };
    if (bg) for (const k of ['fillColor', 'fills', 'fillGradient', 'backgroundImage', 'borderRadius', 'borderWidth', 'borderColor', 'borderStyle',
                             'strokes', 'effects', 'boxShadow', 'opacity', 'blendMode'] as const) {
      if (bg.style[k] !== undefined) (look as Record<string, unknown>)[k] = bg.style[k];
    }
    const box: UIElement = {
      id, name: bg && bg.name && !/^rectangle/i.test(bg.name) ? bg.name : 'Frame', type: 'container', parentId,
      interactions: bg ? bg.interactions : [], semanticProps: {},
      style: {
        x: Math.round(fb.x - o.x), y: Math.round(fb.y - o.y), width: Math.round(fb.w), height: Math.round(fb.h),
        clipContent: false, ...look,
        autoLayout: { enabled: true, direction: inf.direction, gap: inf.gap, align: inf.align, alignCross: inf.alignCross,
                      ...(inf.columns ? { columns: inf.columns, rowGap: inf.rowGap } : {}), ...(inf.wrap ? { wrap: true } : {}),
                      padding, sizingH: 'hug', sizingV: 'hug' }
      }
    };
    const moved = new Set(selectedElementIds);
    set((state) => {
      const at = state.elements.findIndex(e => moved.has(e.id));
      const rest = state.elements.filter(e => !moved.has(e.id));
      const kids = inf.order.map(k => ({ ...items[k], parentId: id }));
      rest.splice(Math.min(at, rest.length), 0, box);
      return {
        elements: [...rest, ...kids],
        frames: state.frames.map(f => ({
          ...f,
          elementIds: [...f.elementIds.filter(e => !moved.has(e)), ...(f.id === parentId ? [id] : [])]
        })),
        selectedElementIds: [id], selectedFrameIds: [], isSaved: false
      };
    });
    pushHistory();
  },

  // Component Master & Instance System
  createMasterComponent: (elementId) => {
    const { pushHistory } = get();
    set((state) => ({
      elements: state.elements.map(el => el.id === elementId ? { ...el, isMasterComponent: true, name: `❖ ${el.name.replace(/^❖ /, '')}` } : el),
      isSaved: false
    }));
    pushHistory();
  },

  instantiateComponent: (masterId, x, y, parentId) => {
    const { elements, pushHistory } = get();
    const master = elements.find(e => e.id === masterId);
    if (!master) return '';

    const newId = `inst-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const instance: UIElement = {
      ...JSON.parse(JSON.stringify(master)),
      id: newId,
      name: `◇ ${master.name.replace(/^❖ /, '')}`,
      isMasterComponent: false,
      masterComponentId: masterId,
      isInstance: true,
      parentId,
      style: {
        ...master.style,
        x: x ?? Number(master.style.x) + 30,
        y: y ?? Number(master.style.y) + 30
      }
    };

    set((state) => ({
      elements: [...state.elements, instance],
      selectedElementIds: [newId],
      isSaved: false
    }));
    pushHistory();
    return newId;
  },

  detachInstance: (instanceId) => {
    set((state) => ({
      elements: state.elements.map(el => el.id === instanceId ? { ...el, isInstance: false, masterComponentId: undefined, name: el.name.replace(/^◇ /, '') } : el),
      isSaved: false
    }));
  },

  // Vector / Pen Tool Mode
  //
  // While a path is edited it sits loose on the canvas at 0,0 with its points
  // in canvas coordinates, so the pen works in one space. Done fits the
  // element round the points and drops it into the frame it was drawn in.
  startVectorEditing: (elementId) => {
    const { elements, frames } = get();
    const existing = elementId ? elements.find(e => e.id === elementId && e.type === 'vectorPath') : undefined;

    if (!existing) {
      const id = `vector-${Date.now()}`;
      const data: VectorData = { points: [], faces: [], isClosed: false };
      const newEl: UIElement = {
        id, name: 'Vector', type: 'vectorPath', interactions: [],
        style: { x: 0, y: 0, width: 1, height: 1, borderColor: '#ebebec', borderWidth: 2, fillColor: 'transparent', vectorData: data },
        semanticProps: {}
      };
      set((state) => ({
        elements: [...state.elements, newEl],
        isVectorEditing: true, editingVectorId: id, vectorTool: 'pen', activeVectorData: data,
        vectorOriginal: null, selectedElementIds: [id], selectedFrameIds: [], selectedVectorPointIds: [], activeTool: 'pen'
      }));
      return;
    }

    // back into canvas coordinates: undo the fit and the scaling
    const vd = existing.style.vectorData || { points: [], faces: [], isClosed: false };
    // where its parent's 0,0 is - a screen, or a frame inside one at any depth
    const po = originOf(existing.parentId, elements, frames);
    let ox = po.x + Number(existing.style.x), oy = po.y + Number(existing.style.y);
    // laid out by auto layout, only the page knows where it is: read it there
    const node = typeof document !== 'undefined' ? document.querySelector(`[data-el-id="${existing.id}"]`) : null;
    const canvas = typeof document !== 'undefined' ? document.querySelector('[data-canvas]') : null;
    if (node && canvas && inFlow(existing, elements, frames)) {
      const r = node.getBoundingClientRect(), c = canvas.getBoundingClientRect(), v = get().viewport;
      ox = (r.left - c.left - v.x) / v.zoom; oy = (r.top - c.top - v.y) / v.zoom;
    }
    const sx = vd.w ? Number(existing.style.width) / vd.w : 1, sy = vd.h ? Number(existing.style.height) / vd.h : 1;
    const scaleH = (h?: { x: number; y: number }) => h && { x: h.x * sx, y: h.y * sy };
    const place = (pts: VectorPoint[]) => pts.map(p => ({ ...p, x: ox + p.x * sx, y: oy + p.y * sy, handleIn: scaleH(p.handleIn), handleOut: scaleH(p.handleOut) }));
    const subs = (vd.subpaths || []).map(sp => ({ ...sp, points: place(sp.points) }));
    const cur = { points: place(vd.points), isClosed: vd.isClosed };
    const data: VectorData = {
      ...vd, w: undefined, h: undefined,
      ...(cur.isClosed ? { subpaths: [...subs, cur], points: [], isClosed: false } : { subpaths: subs, points: cur.points })
    };
    set((state) => ({
      elements: state.elements.map(e => e.id === existing.id
        ? { ...e, parentId: undefined, style: { ...e.style, x: 0, y: 0, width: 1, height: 1, vectorData: data } } : e),
      frames: state.frames.map(fr => fr.elementIds.includes(existing.id) ? { ...fr, elementIds: fr.elementIds.filter(i => i !== existing.id) } : fr),
      isVectorEditing: true, editingVectorId: existing.id, vectorTool: 'select', activeVectorData: data,
      vectorOriginal: existing, selectedElementIds: [existing.id], selectedVectorPointIds: [], activeTool: 'pen'
    }));
  },

  setVectorTool: (tool) => set({ vectorTool: tool }),

  addVectorPoint: (x, y) => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd) return;
    const pt: VectorPoint = { id: `pt-${Date.now()}-${vd.points.length}`, x: Math.round(x), y: Math.round(y), isCorner: true };
    // the new line (last point to this one) gets its crossings now, once -
    // checked against the other lines, nothing else
    const prev = vd.points[vd.points.length - 1];
    const added: VectorData = { ...vd, points: [...vd.points, pt] };
    const data: VectorData = prev ? withCrossings(added, new Set([prev.id, pt.id])) : added;
    set({ activeVectorData: data, selectedVectorPointIds: [pt.id] });
    get().updateElementStyle(id, { vectorData: data });
  },

  updateVectorPoint: (pointId, updates) => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd) return;
    const upd = (pts: VectorPoint[]) => pts.map(p => p.id === pointId ? { ...p, ...updates } : p);
    const data: VectorData = { ...vd, points: upd(vd.points), subpaths: vd.subpaths?.map(sp => ({ ...sp, points: upd(sp.points) })) };
    set({ activeVectorData: data });
    get().updateElementStyle(id, { vectorData: data });
  },

  removeVectorPoint: (pointId) => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd) return;
    // delete and heal (as Figma): the neighbours reshape to keep the curve
    const data: VectorData = healDelete(vd, [pointId]);
    const points = data.points;
    set({ activeVectorData: data, selectedVectorPointIds: points.length ? [points[points.length - 1].id] : [] });
    get().updateElementStyle(id, { vectorData: data });
  },

  // Joins the last point back to the first. No fill is added: as in Figma,
  // a closed path gets a fill from the Fill panel (or the paint bucket).
  closeVectorPath: () => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd || vd.points.length < 3) return;
    // only this path's lines (the closing one, and any moved since) are checked
    const data: VectorData = withCrossings({ ...vd, subpaths: [...(vd.subpaths || []), { points: vd.points, isClosed: true }], points: [], isClosed: false },
                                           new Set(vd.points.map(p => p.id)));
    set({ activeVectorData: data, selectedVectorPointIds: [] });
    get().updateElementStyle(id, { vectorData: data });
  },

  setVectorData: (vd) => {
    const id = get().editingVectorId;
    if (id) get().updateElementStyle(id, { vectorData: vd });
  },

  setVectorRegion: (key, color) => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd) return;
    const regions = { ...(vd.regions || {}) };
    if (color) regions[key] = color; else delete regions[key];
    get().updateElementStyle(id, { vectorData: { ...vd, regions } });
  },

  booleanSelection: (op) => {
    const { elements, frames, selectedElementIds } = get();
    const sel = elements.filter(e => selectedElementIds.includes(e.id));
    // a boolean group selected: change what it does
    if (sel.length === 1 && sel[0].type === 'container' && sel[0].style.booleanOp) {
      get().updateElementStyle(sel[0].id, { booleanOp: op });
      get().updateElement(sel[0].id, { name: op[0].toUpperCase() + op.slice(1) });
      return;
    }
    const shapes = sel.filter(e => BOOLEANABLE.has(e.type));
    if (shapes.length < 2) return;
    // bottom first, as in the layer order; the group sits where the bottom one is
    const order = elements.filter(e => shapes.includes(e));
    const parentId = order[0].parentId;
    const boxes = order.map(e => absBoxOf(e, elements, frames));
    const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
    const x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h));
    const o = originOf(parentId, elements, frames);
    const id = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const base = order[0].style;
    const group: UIElement = {
      id, name: op[0].toUpperCase() + op.slice(1), type: 'container', parentId, interactions: [], semanticProps: {},
      style: {
        x: Math.round(x0 - o.x), y: Math.round(y0 - o.y), width: Math.round(x1 - x0), height: Math.round(y1 - y0),
        booleanOp: op,
        // it wears the bottom shape's paint, as in Figma
        fillColor: base.fillColor && base.fillColor !== 'transparent' ? base.fillColor : '#ebebec',
        borderColor: base.borderColor, borderWidth: order[0].type === 'vectorPath' ? 0 : base.borderWidth
      }
    };
    const moved = new Set(order.map(e => e.id));
    set((state) => {
      const at = state.elements.findIndex(e => moved.has(e.id));
      const rest = state.elements.filter(e => !moved.has(e.id));
      rest.splice(Math.min(at, rest.length), 0, group);
      const kids = order.map((e, i) => ({ ...e, parentId: id, style: { ...e.style, x: Math.round(boxes[i].x - x0), y: Math.round(boxes[i].y - y0) } }));
      return {
        elements: [...rest, ...kids],
        frames: state.frames.map(f => ({ ...f, elementIds: [...f.elementIds.filter(e => !moved.has(e)), ...(f.id === parentId ? [id] : [])] })),
        selectedElementIds: [id], selectedFrameIds: [], isSaved: false
      };
    });
  },

  maskSelection: () => {
    const { elements, selectedElementIds } = get();
    const sel = elements.filter(e => selectedElementIds.includes(e.id));
    if (sel.length === 1) {
      const m = sel[0].style.isMask ? sel[0] : elements.find(e => e.parentId === sel[0].id && e.style.isMask);
      if (m) get().updateElementStyle(m.id, { isMask: undefined });
      return;
    }
    if (sel.length < 2 || sel.some(e => e.parentId !== sel[0].parentId)) return;
    // bottom first, as in the layer order: that one is the mask
    const bottom = elements.find(e => selectedElementIds.includes(e.id))!;
    get().wrapSelection('group');
    const gid = get().selectedElementIds[0];
    set((state) => ({
      elements: state.elements.map(e => e.id === gid ? { ...e, name: 'Mask group' }
        : e.id === bottom.id ? { ...e, style: { ...e.style, isMask: true } } : e)
    }));
  },

  moveToFlow: (id, parentId, index) => {
    set((state) => {
      const el = state.elements.find(e => e.id === id);
      if (!el) return state;
      const rest = state.elements.filter(e => e.id !== id);
      // its new neighbours: the parent's children that are laid out
      const sibs = rest.filter(e => e.parentId === parentId && !e.style.absolutePosition);
      const at = index < sibs.length ? rest.indexOf(sibs[index])
               : sibs.length ? rest.indexOf(sibs[sibs.length - 1]) + 1 : rest.length;
      rest.splice(at, 0, { ...el, parentId, style: { ...el.style, absolutePosition: false } });
      const moved = el.parentId !== parentId;
      return {
        elements: rest,
        frames: moved ? state.frames.map(f => ({
          ...f,
          elementIds: [...f.elementIds.filter(e => e !== id), ...(f.id === parentId ? [id] : [])]
        })) : state.frames,
        isSaved: false
      };
    });
  },

  moveLayers: (ids, parentId, refId, where = 'before') => {
    const { elements, frames } = get();
    // never into itself or something inside it
    if (parentId && ids.some(id => subtreeIds(id, elements).includes(parentId))) return;
    const moving = elements.filter(e => ids.includes(e.id));   // keep their layer order
    if (!moving.length || ids.includes(refId!)) return;
    const o = originOf(parentId, elements, frames);
    const flows = flowsChildren(parentId, elements, frames);
    const moved = moving.map(e => {
      if (e.parentId === parentId) return e;
      const b = absBoxOf(e, elements, frames);
      return { ...e, parentId, style: { ...e.style, x: Math.round(b.x - o.x), y: Math.round(b.y - o.y), ...(flows ? { absolutePosition: false } : {}) } };
    });
    let next = elements.filter(e => !ids.includes(e.id));
    const ref = refId ? next.findIndex(e => e.id === refId) : -1;
    const sibs = next.filter(e => e.parentId === parentId);
    const at = ref >= 0 ? ref + (where === 'after' ? 1 : 0)
             : sibs.length ? next.indexOf(sibs[sibs.length - 1]) + 1 : next.length;
    next.splice(at, 0, ...moved);
    // a group left with nothing in it goes, as in Figma
    const left = new Set(moving.map(e => e.parentId));
    const gone = new Set(next.filter(e => left.has(e.id) && e.style.isGroup && !next.some(k => k.parentId === e.id)).map(e => e.id));
    next = next.filter(e => !gone.has(e.id));
    set({
      elements: next,
      frames: frames.map(f => ({ ...f, elementIds: [...f.elementIds.filter(e => !ids.includes(e) && !gone.has(e)), ...(f.id === parentId ? ids : [])] })),
      selectedElementIds: ids, selectedFrameIds: [], isSaved: false
    });
  },

  wrapSelection: (as) => {
    const { elements, frames, selectedElementIds } = get();
    const sel = elements.filter(e => selectedElementIds.includes(e.id));
    if (!sel.length) return;
    // framing one group turns that group into the frame (as in Figma)
    if (as === 'frame' && sel.length === 1 && sel[0].style.isGroup) { get().convertToFrame(); return; }
    const parentId = sel[0].parentId;
    const boxes = sel.map(e => absBoxOf(e, elements, frames));
    const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
    const x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h));
    const o = originOf(parentId, elements, frames);
    const id = `el-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const box: UIElement = {
      id, name: as === 'group' ? 'Group' : 'Frame', type: 'container', parentId, interactions: [], semanticProps: {},
      style: {
        x: Math.round(x0 - o.x), y: Math.round(y0 - o.y), width: Math.round(x1 - x0), height: Math.round(y1 - y0),
        fillColor: as === 'frame' ? '#ffffff' : 'transparent', clipContent: as === 'frame', isGroup: as === 'group' || undefined
      }
    };
    const moved = new Set(sel.map(e => e.id));
    set((state) => {
      // the group takes the place of the topmost of them; they keep their order
      const top = Math.max(...state.elements.map((e, i) => moved.has(e.id) ? i : -1));
      const before = state.elements.slice(0, top + 1).filter(e => !moved.has(e.id));
      const after = state.elements.slice(top + 1);
      const kids = state.elements.filter(e => moved.has(e.id)).map(e => {
        const b = boxes[sel.findIndex(x => x.id === e.id)];
        return { ...e, parentId: id, style: { ...e.style, x: Math.round(b.x - x0), y: Math.round(b.y - y0) } };
      });
      return {
        elements: [...before, box, ...kids, ...after],
        frames: state.frames.map(f => ({ ...f, elementIds: [...f.elementIds.filter(e => !moved.has(e)), ...(f.id === parentId ? [id] : [])] })),
        selectedElementIds: [id], selectedFrameIds: [], isSaved: false
      };
    });
  },

  ungroupSelection: () => {
    const { elements, frames, selectedElementIds } = get();
    const boxes = elements.filter(e => selectedElementIds.includes(e.id) && e.type === 'container' && !e.style.booleanOp);
    if (!boxes.length) return;
    let next = [...elements];
    let fr = frames;
    const freed: string[] = [];
    for (const g of boxes) {
      const go = absBoxOf(g, next, fr);
      const po = originOf(g.parentId, next, fr);
      const kids = next.filter(e => e.parentId === g.id);
      // each comes out where it is on the canvas, into the group's parent,
      // at the group's place in the layer order
      const out = kids.map(k => ({ ...k, parentId: g.parentId, style: { ...k.style, x: Math.round(go.x + Number(k.style.x) - po.x), y: Math.round(go.y + Number(k.style.y) - po.y) } }));
      const at = next.findIndex(e => e.id === g.id);
      next = next.filter(e => e.id !== g.id && !kids.includes(e));
      next.splice(Math.min(at, next.length), 0, ...out);
      fr = fr.map(f => f.id === g.parentId ? { ...f, elementIds: [...f.elementIds.filter(x => x !== g.id), ...out.map(k => k.id)] } : f);
      freed.push(...out.map(k => k.id));
    }
    set({ elements: next, frames: fr, selectedElementIds: freed, isSaved: false });
  },

  fitGroup: (id) => {
    const { elements } = get();
    const g = elements.find(e => e.id === id);
    const kids = elements.filter(e => e.parentId === id && !e.hidden);
    if (!g || !kids.length) return;
    const x0 = Math.min(...kids.map(k => Number(k.style.x))), y0 = Math.min(...kids.map(k => Number(k.style.y)));
    const x1 = Math.max(...kids.map(k => Number(k.style.x) + (Number(k.style.width) || 0))), y1 = Math.max(...kids.map(k => Number(k.style.y) + (Number(k.style.height) || 0)));
    if (!x0 && !y0 && Math.round(x1) === Number(g.style.width) && Math.round(y1) === Number(g.style.height)) return;
    set((state) => ({
      elements: state.elements.map(e =>
        e.id === id ? { ...e, style: { ...e.style, x: Math.round(Number(g.style.x) + x0), y: Math.round(Number(g.style.y) + y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) } }
        : e.parentId === id ? { ...e, style: { ...e.style, x: Math.round(Number(e.style.x) - x0), y: Math.round(Number(e.style.y) - y0) } } : e)
    }));
  },

  convertToFrame: () => {
    const { selectedElementIds } = get();
    const shapes = new Set(['rectangle', 'ellipse', 'polygon', 'star', 'vectorPath']);
    set((state) => ({
      elements: state.elements.map(e => {
        if (!selectedElementIds.includes(e.id)) return e;
        // a group: the same box and contents, now a frame (nothing changes on screen)
        if (e.style.isGroup) return { ...e, name: e.name === 'Group' ? 'Frame' : e.name, style: { ...e.style, isGroup: undefined } };
        if (!shapes.has(e.type)) return e;
        return {
          ...e, type: 'container' as const,
          style: {
            ...e.style,
            // a circle / triangle / star / drawn path keeps its outline
            frameShape: e.type === 'rectangle' ? undefined : e.type as 'ellipse' | 'polygon' | 'star' | 'vectorPath',
            // a path's own fill shows, as the frame's
            fillColor: e.type === 'vectorPath' && !(e.style.vectorData?.isClosed || e.style.vectorData?.subpaths?.some(p => p.isClosed)) ? 'transparent' : e.style.fillColor,
            clipContent: true
          }
        };
      }),
      isSaved: false
    }));
  },

  editShapePoints: (id) => {
    const el = get().elements.find(e => e.id === id);
    if (!el) return;
    if (el.type === 'vectorPath') { get().startVectorEditing(id); return; }
    if (!['rectangle', 'ellipse', 'polygon', 'star'].includes(el.type)) return;
    set({ selectedElementIds: [id], selectedFrameIds: [] });
    get().flattenSelection();
    const vid = get().selectedElementIds[0];
    // keep its name
    get().updateElement(vid, { name: el.name });
    get().startVectorEditing(vid);
  },

  flattenSelection: () => {
    const { elements, frames, selectedElementIds } = get();
    const order = elements.filter(e => selectedElementIds.includes(e.id) && BOOLEANABLE.has(e.type));
    if (!order.length) return;
    // every outline, in canvas coordinates (a boolean group gives its result)
    const d = order.map(e => {
      const o = originOf(e.parentId, elements, frames);
      return shapeD(e, o.x, o.y, elements);
    }).filter(Boolean).join(' ');
    if (!d) return;
    // where the outlines cross, a point on each
    const raw = withCrossings(dToVectorData(d));
    const b = vectorBounds(raw);
    const shift = (pts: VectorPoint[]) => pts.map(p => ({ ...p, x: p.x - b.x0, y: p.y - b.y0 }));
    const data: VectorData = { ...raw, w: b.w, h: b.h, points: shift(raw.points), subpaths: raw.subpaths?.map(sp => ({ ...sp, points: shift(sp.points) })) };
    const base = order[0];
    const parentId = base.parentId;
    const o = originOf(parentId, elements, frames);
    const id = `vector-${Date.now()}`;
    const fill = base.style.fillColor && base.style.fillColor !== 'transparent' ? base.style.fillColor : (base.type === 'vectorPath' ? 'transparent' : '#ebebec');
    const vec: UIElement = {
      id, name: order.length === 1 && base.style.booleanOp ? base.name : 'Vector', type: 'vectorPath', parentId, interactions: [], semanticProps: {},
      style: {
        x: Math.round(b.x0 - o.x), y: Math.round(b.y0 - o.y), width: Math.round(b.w), height: Math.round(b.h),
        fillColor: fill, borderColor: base.style.borderColor || '#ebebec',
        borderWidth: base.type === 'vectorPath' ? (base.style.borderWidth ?? 2) : (base.style.borderWidth || 0),
        opacity: base.style.opacity, effects: base.style.effects, blendMode: base.style.blendMode, vectorData: data
      }
    };
    // the originals go (with what is inside them); the vector takes the bottom one's place
    const gone = new Set(order.flatMap(e => subtreeIds(e.id, elements)));
    set((state) => {
      const at = state.elements.findIndex(e => e.id === base.id);
      const next = state.elements.filter(e => !gone.has(e.id));
      next.splice(state.elements.slice(0, at).filter(e => !gone.has(e.id)).length, 0, vec);
      return {
        elements: next,
        frames: state.frames.map(f => ({ ...f, elementIds: [...f.elementIds.filter(e => !gone.has(e)), ...(f.id === parentId ? [id] : [])] })),
        selectedElementIds: [id], selectedFrameIds: [], isSaved: false
      };
    });
  },

  fillVectorFace: (_pointIds, color = '#ebebec') => {
    const id = get().editingVectorId;
    const vd = id && get().elements.find(e => e.id === id)?.style.vectorData;
    if (!id || !vd || vd.points.length < 3) return;
    const data: VectorData = { ...vd, isClosed: true };
    set({ activeVectorData: data });
    get().updateElementStyle(id, { vectorData: data, fillColor: color });
  },

  toggleFaceFill: () => {
    const id = get().editingVectorId;
    const el = id && get().elements.find(e => e.id === id);
    if (!el) return;
    const filled = el.style.fillColor && el.style.fillColor !== 'transparent';
    get().updateElementStyle(el.id, { fillColor: filled ? 'transparent' : '#ebebec' });
  },

  finishVectorEditing: () => {
    const { editingVectorId: id, elements, frames, vectorOriginal } = get();
    const el = id ? elements.find(e => e.id === id) : undefined;
    const vd = el?.style.vectorData;
    const end = { isVectorEditing: false, editingVectorId: null, activeVectorData: null, vectorOriginal: null, selectedVectorPointIds: [], activeTool: 'select' as const };
    // the path being drawn joins the finished ones (a lone point is dropped)
    const paths = [...(vd?.subpaths || []), ...(vd && vd.points.length > 1 ? [{ points: vd.points, isClosed: vd.isClosed }] : [])];
    if (!el || !vd || !paths.length) {
      // nothing drawn worth keeping
      set((state) => ({ ...end, elements: state.elements.filter(e => e.id !== id), selectedElementIds: [] }));
      return;
    }
    // lines that cross get a point there
    const merged: VectorData = withCrossings(paths.length === 1
      ? { ...vd, points: paths[0].points, isClosed: paths[0].isClosed, subpaths: undefined }
      : { ...vd, points: paths[paths.length - 1].points, isClosed: paths[paths.length - 1].isClosed, subpaths: paths.slice(0, -1) });
    const b = vectorBounds(merged);
    // an edited path goes back where it was; a new one into the deepest frame
    // (screen or frame inside one) it was drawn in
    const parentId = vectorOriginal ? vectorOriginal.parentId : get().parentAt(b.x0, b.y0).id;
    const po = originOf(parentId, elements, frames);
    const inScreen = frames.some(fr => fr.id === parentId);
    const shift = (pts: VectorPoint[]) => pts.map(p => ({ ...p, x: p.x - b.x0, y: p.y - b.y0 }));
    const data: VectorData = { ...merged, w: b.w, h: b.h, points: shift(merged.points), subpaths: merged.subpaths?.map(sp => ({ ...sp, points: shift(sp.points) })) };
    set((state) => ({
      ...end,
      elements: state.elements.map(e => e.id === id ? {
        ...e, parentId,
        style: { ...e.style, x: Math.round(b.x0 - po.x), y: Math.round(b.y0 - po.y), width: Math.round(b.w), height: Math.round(b.h), vectorData: data }
      } : e),
      frames: inScreen ? state.frames.map(fr => fr.id === parentId && !fr.elementIds.includes(id!) ? { ...fr, elementIds: [...fr.elementIds, id!] } : fr) : state.frames,
      selectedElementIds: [id!]
    }));
  },

  cancelVectorEditing: () => {
    const { editingVectorId: id, vectorOriginal: orig } = get();
    set((state) => ({
      isVectorEditing: false, editingVectorId: null, activeVectorData: null, vectorOriginal: null,
      selectedVectorPointIds: [], activeTool: 'select',
      elements: orig ? state.elements.map(e => e.id === id ? orig : e) : state.elements.filter(e => e.id !== id),
      frames: orig?.parentId ? state.frames.map(fr => fr.id === orig.parentId && !fr.elementIds.includes(orig.id) ? { ...fr, elementIds: [...fr.elementIds, orig.id] } : fr) : state.frames,
      selectedElementIds: orig ? [orig.id] : []
    }));
  },

  // Prototype Actions
  startWiring: (sourceElementId, sourceFrameId) => {
    set({
      isWiring: true,
      wireSourceElementId: sourceElementId,
      wireSourceFrameId: sourceFrameId || null,
      activeTool: 'prototypeWire'
    });
  },

  updateWireMousePos: (x, y) => set({ wireMousePos: { x, y } }),

  finishWiring: (targetFrameId) => {
    const { wireSourceElementId, pushHistory } = get();
    if (!wireSourceElementId) return;

    const newInteraction: PrototypeInteraction = {
      id: `interaction-${Date.now()}`,
      trigger: 'onClick',
      action: 'navigate',
      targetFrameId,
      transition: 'slideLeft',
      durationMs: 300,
      easing: 'spring'
    };

    set((state) => ({
      elements: state.elements.map(el => 
        el.id === wireSourceElementId 
          ? { ...el, interactions: [...el.interactions, newInteraction] }
          : el
      ),
      isWiring: false,
      wireSourceElementId: null,
      wireSourceFrameId: null,
      wireMousePos: null,
      activeTool: 'select',
      isSaved: false
    }));
    pushHistory();
  },

  cancelWiring: () => {
    set({
      isWiring: false,
      wireSourceElementId: null,
      wireSourceFrameId: null,
      wireMousePos: null,
      activeTool: 'select'
    });
  },

  addInteraction: (elementId, interaction) => {
    const { pushHistory } = get();
    set((state) => ({
      elements: state.elements.map(el => 
        el.id === elementId 
          ? { ...el, interactions: [...el.interactions, interaction] }
          : el
      ),
      isSaved: false
    }));
    pushHistory();
  },

  removeInteraction: (elementId, interactionId) => {
    const { pushHistory } = get();
    set((state) => ({
      elements: state.elements.map(el => 
        el.id === elementId 
          ? { ...el, interactions: el.interactions.filter(i => i.id !== interactionId) }
          : el
      ),
      isSaved: false
    }));
    pushHistory();
  },

  setStartingFrame: (frameId) => {
    set((state) => ({
      frames: state.frames.map(f => ({
        ...f,
        isStartingFrame: f.id === frameId
      })),
      isSaved: false
    }));
  },

  // Interactive Live Player
  startPlaying: (startFrameId) => {
    const { frames } = get();
    const target = startFrameId 
      ? startFrameId 
      : frames.find(f => f.isStartingFrame)?.id || frames[0]?.id || null;

    if (!target) return;

    set({
      isPlaying: true,
      currentPlayingFrameId: target,
      activeOverlays: [],
      prototypeNavigationHistory: [target]
    });
  },

  stopPlaying: () => {
    set({
      isPlaying: false,
      activeOverlays: []
    });
  },

  navigateInPlayer: (targetFrameId) => {
    set((state) => ({
      currentPlayingFrameId: targetFrameId,
      prototypeNavigationHistory: [...state.prototypeNavigationHistory, targetFrameId],
      activeOverlays: []
    }));
  },

  navigateBackInPlayer: () => {
    const { prototypeNavigationHistory } = get();
    if (prototypeNavigationHistory.length > 1) {
      const newHistory = [...prototypeNavigationHistory];
      newHistory.pop();
      const prevFrameId = newHistory[newHistory.length - 1];
      set({
        currentPlayingFrameId: prevFrameId,
        prototypeNavigationHistory: newHistory,
        activeOverlays: []
      });
    }
  },

  openOverlayInPlayer: (overlay) => {
    set((state) => ({
      activeOverlays: [...state.activeOverlays, overlay]
    }));
  },

  closeOverlayInPlayer: () => {
    set((state) => ({
      activeOverlays: state.activeOverlays.slice(0, -1)
    }));
  },

  setDragState: (state) => set((prev) => ({ dragState: { ...prev.dragState, ...state } })),
  setSnapGuides: (guides) => set({ snapGuides: guides }),

  finishDrawingShape: (type, startX, startY, endX, endY) => {
    const LINE_BOX = 10;                 // a line's box: thin, centred on the line, easy to grab
    const x = Math.round(Math.min(startX, endX));
    const y = Math.round(Math.min(startY, endY));
    const width = Math.round(Math.max(Math.abs(endX - startX), 20));
    const height = Math.round(Math.max(Math.abs(endY - startY), 20));

    if (type === 'frame') {
      const p = get().parentAt(x, y);
      if (p.id) {
        const id = get().createShapeAt('container', x - p.x, y - p.y, width, height, p.id);
        get().updateElementStyle(id, { fillColor: '#ffffff', borderWidth: 0, borderRadius: 0, padding: undefined, display: undefined, clipContent: true });
        get().updateElement(id, { name: 'Frame' });
      } else get().addCustomFrame(x, y, width, height);
    } else if (type === 'section') {
      get().addSection(x, y, width, height);
    } else if (type === 'line' || type === 'arrow') {
      // As in Figma: from where the press was to where it let go, at any
      // angle - a length, turned. A click without a drag makes a 100px line.
      let dx = endX - startX, dy = endY - startY;
      if (Math.hypot(dx, dy) < 4) { dx = 100; dy = 0; }
      const r2 = (v: number) => Math.round(v * 100) / 100;      // whole pixels would shift the ends
      const len = Math.max(1, r2(Math.hypot(dx, dy))), cx = startX + dx / 2, cy = startY + dy / 2;
      const p = get().parentAt(Math.round(cx), Math.round(cy));
      const id = get().createShapeAt(toolToElementType(type), r2(cx - len / 2) - p.x, r2(cy - LINE_BOX / 2) - p.y, len, LINE_BOX, p.id);
      const deg = Math.round(Math.atan2(dy, dx) * 180 / Math.PI * 100) / 100;
      get().updateElementStyle(id, { rotation: deg || undefined, borderWidth: 2, borderColor: get().elements.find(e => e.id === id)?.style.borderColor || '#ebebec' });
    } else {
      // Drawn inside a frame, it belongs to that frame - as in Figma. It used
      // to float above the frame instead, and anything floating draws above
      // everything in a frame whatever the layer order says.
      const p = get().parentAt(x, y);
      get().createShapeAt(toolToElementType(type), x - p.x, y - p.y, width, height, p.id);
    }
  },

  // History Undo / Redo
  //
  // Every change to the document is recorded on its own (see the subscriber
  // at the bottom of this file) - a drag, a colour, typing - so nothing has to
  // remember to call this. A snapshot holds the arrays themselves: the store
  // never edits them in place, so no copy is needed and big images cost nothing.
  pushHistory: () => {
    if (historyHold) return;          // an AI reply is under way: it is one step
    const { frames, sections, elements, history, historyIndex } = get();
    const top = history[historyIndex];
    if (top && top.frames === frames && top.sections === sections && top.elements === elements) return;
    const sliced = history.slice(0, historyIndex + 1).slice(-HISTORY_LIMIT);
    set({
      history: [...sliced, { frames, sections, elements }],
      historyIndex: sliced.length
    });
  },

  undo: () => {
    get().pushHistory();             // a change not yet recorded is the step undone
    const { history, historyIndex } = get();
    if (historyIndex > 0) {
      const prev = history[historyIndex - 1];
      set({
        frames: prev.frames,
        sections: prev.sections || [],
        elements: prev.elements,
        historyIndex: historyIndex - 1,
        inlineEditingElementId: null,
        isSaved: false
      });
      get().pruneSelection();
    }
  },

  redo: () => {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) {
      const next = history[historyIndex + 1];
      set({
        frames: next.frames,
        sections: next.sections || [],
        elements: next.elements,
        historyIndex: historyIndex + 1,
        inlineEditingElementId: null,
        isSaved: false
      });
      get().pruneSelection();
    }
  },

  // Keep the selection on whatever still exists (undo used to drop it all).
  pruneSelection: () => set((state) => ({
    selectedElementIds: state.selectedElementIds.filter(id => state.elements.some(e => e.id === id)),
    selectedFrameIds: state.selectedFrameIds.filter(id => state.frames.some(f => f.id === id)),
    selectedSectionIds: state.selectedSectionIds.filter(id => state.sections.some(sc => sc.id === id))
  })),

  // Project Management Methods
  loadStarterProject: (projectId) => {
    const project = STARTER_PROJECTS.find(p => p.id === projectId) || STARTER_PROJECTS[0];
    const newProjId = `proj-${Date.now()}`;
    set({
      projectId: newProjId,
      projectName: project.name,
      activeProjectId: project.id,
      frames: JSON.parse(JSON.stringify(project.frames)),
      sections: [],
      elements: JSON.parse(JSON.stringify(project.elements)),
      prototypeFlows: JSON.parse(JSON.stringify(project.flows)),
      selectedFrameIds: [],
      selectedSectionIds: [],
      selectedElementIds: [],
      isSaved: true,
      lastSavedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      history: [{
        frames: JSON.parse(JSON.stringify(project.frames)),
        sections: [],
        elements: JSON.parse(JSON.stringify(project.elements))
      }],
      historyIndex: 0,
      viewport: { x: 100, y: 50, zoom: 0.85 }
    });
  },

  createNewProject: (name = 'Untitled Prototype', templateId) => {
    if (templateId) {
      get().loadStarterProject(templateId);
      set({ projectName: name, isProjectMenuOpen: false });
      return;
    }

    const newProjId = `proj-${Date.now()}`;
    set({
      projectId: newProjId,
      projectName: name,
      activeProjectId: 'custom',
      frames: [],
      sections: [],
      elements: [],
      prototypeFlows: [],
      variables: [],
      comments: [],
      guides: [],
      selectedFrameIds: [],
      selectedSectionIds: [],
      selectedElementIds: [],
      isSaved: true,
      lastSavedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      history: [{ frames: [], sections: [], elements: [] }],
      historyIndex: 0,
      viewport: { x: 100, y: 100, zoom: 1 },
      isProjectMenuOpen: false
    });
  },

  saveCurrentProject: (customName) => {
    const { projectId, projectName, frames, sections, elements, prototypeFlows, variables, comments, guides } = get();
    const finalName = customName || projectName;
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

    const fullData = {
      version: '1.0.0',
      appName: 'ProtoJam',
      projectId,
      projectName: finalName,
      updatedAt: `${dateStr} at ${timeStr}`,
      frames,
      sections,
      elements,
      guides,
      prototypeFlows,
      variables,
      comments
    };

    try {
      localStorage.setItem(`${STORAGE_KEY_PROJECT_PREFIX}${projectId}`, JSON.stringify(fullData));

      const existingList = getInitialSavedProjects();
      const metaItem: SavedProjectMeta = {
        id: projectId,
        name: finalName,
        updatedAt: `${dateStr} at ${timeStr}`,
        frameCount: frames.length,
        elementCount: elements.length
      };

      const updatedList = [metaItem, ...existingList.filter(p => p.id !== projectId)].slice(0, 20);
      localStorage.setItem(STORAGE_KEY_SAVED_LIST, JSON.stringify(updatedList));

      set({
        projectName: finalName,
        isSaved: true,
        lastSavedAt: timeStr,
        savedProjects: updatedList
      });
    } catch (err) {
      console.error('Failed to save project to localStorage', err);
    }
  },

  saveAsFile: () => {
    const { exportProjectData, projectName } = get();
    const data = exportProjectData();
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'project';
    a.download = `${safeName}.protojam`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    get().saveCurrentProject();
  },

  loadProjectFromData: (projectData) => {
    const newProjId = projectData.projectId || `proj-${Date.now()}`;
    const name = projectData.projectName || 'Imported Prototype';
    const frames = projectData.frames || [];
    const sections = projectData.sections || [];
    const elements = projectData.elements || [];
    const flows = projectData.prototypeFlows || [];
    const variables = projectData.variables || [];
    const comments = projectData.comments || [];

    set({
      projectId: newProjId,
      projectName: name,
      frames: JSON.parse(JSON.stringify(frames)),
      sections: JSON.parse(JSON.stringify(sections)),
      elements: JSON.parse(JSON.stringify(elements)),
      prototypeFlows: JSON.parse(JSON.stringify(flows)),
      variables: JSON.parse(JSON.stringify(variables)),
      comments: JSON.parse(JSON.stringify(comments)),
      guides: JSON.parse(JSON.stringify(projectData.guides || [])),
      selectedFrameIds: [],
      selectedSectionIds: [],
      selectedElementIds: [],
      isSaved: true,
      lastSavedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      history: [{
        frames: JSON.parse(JSON.stringify(frames)),
        sections: JSON.parse(JSON.stringify(sections)),
        elements: JSON.parse(JSON.stringify(elements))
      }],
      historyIndex: 0,
      isProjectMenuOpen: false
    });

    get().zoomToFit();
  },

  loadSavedProjectById: (id) => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_PROJECT_PREFIX}${id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        get().loadProjectFromData(parsed);
      }
    } catch (e) {
      console.error('Failed to load project from storage', e);
    }
  },

  deleteSavedProjectById: (id) => {
    try {
      localStorage.removeItem(`${STORAGE_KEY_PROJECT_PREFIX}${id}`);
      const list = getInitialSavedProjects().filter(p => p.id !== id);
      localStorage.setItem(STORAGE_KEY_SAVED_LIST, JSON.stringify(list));
      set({ savedProjects: list });
    } catch (e) {
      console.error('Failed to delete project', e);
    }
  },

  refreshSavedProjectsList: () => {
    set({ savedProjects: getInitialSavedProjects() });
  },

  exportProjectData: () => {
    const { projectId, projectName, frames, sections, elements, prototypeFlows, variables, comments, guides } = get();
    return {
      version: '1.0.0',
      appName: 'ProtoJam Desktop',
      projectId,
      projectName,
      exportDate: new Date().toISOString(),
      frames,
      sections,
      elements,
      guides,
      prototypeFlows,
      variables,
      comments
    };
  },

  // ---------------- Design Variables ----------------
  addVariable: (name, type, value) => {
    const id = `var-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    set((state) => ({
      variables: [...state.variables, { id, name, type, value }],
      isSaved: false
    }));
    return id;
  },

  updateVariable: (id, updates) => {
    set((state) => {
      const nextVariables = state.variables.map(v => v.id === id ? { ...v, ...updates } : v);
      // If the value changed, propagate it live to every element bound to this variable.
      let nextElements = state.elements;
      if ('value' in updates) {
        const changed = nextVariables.find(v => v.id === id);
        if (changed) {
          nextElements = state.elements.map(el => {
            if (!el.style.boundVariables) return el;
            const boundKeys = (Object.entries(el.style.boundVariables) as [string, string][])
              .filter(([, varId]) => varId === id)
              .map(([key]) => key);
            if (boundKeys.length === 0) return el;
            const styleUpdates: Record<string, string | number> = {};
            boundKeys.forEach(key => { styleUpdates[key] = changed.value; });
            return { ...el, style: { ...el.style, ...styleUpdates } };
          });
        }
      }
      return { variables: nextVariables, elements: nextElements, isSaved: false };
    });
  },

  deleteVariable: (id) => {
    set((state) => ({
      variables: state.variables.filter(v => v.id !== id),
      elements: state.elements.map(el => {
        if (!el.style.boundVariables) return el;
        const stillBound = Object.entries(el.style.boundVariables).filter(([, varId]) => varId !== id);
        if (stillBound.length === Object.keys(el.style.boundVariables).length) return el;
        return { ...el, style: { ...el.style, boundVariables: Object.fromEntries(stillBound) } };
      }),
      isSaved: false
    }));
  },

  bindStyleToVariable: (elementId, styleKey, variableId) => {
    set((state) => {
      const variable = state.variables.find(v => v.id === variableId);
      if (!variable) return state;
      return {
        elements: state.elements.map(el => el.id === elementId ? {
          ...el,
          style: {
            ...el.style,
            [styleKey]: variable.value,
            boundVariables: { ...el.style.boundVariables, [styleKey]: variableId }
          }
        } : el),
        isSaved: false
      };
    });
  },

  unbindStyleVariable: (elementId, styleKey) => {
    set((state) => ({
      elements: state.elements.map(el => {
        if (el.id !== elementId || !el.style.boundVariables) return el;
        const { [styleKey]: _removed, ...rest } = el.style.boundVariables;
        return { ...el, style: { ...el.style, boundVariables: rest } };
      }),
      isSaved: false
    }));
  },

  // ---------------- Canvas Comments ----------------
  setActiveCommentId: (id) => set({ activeCommentId: id }),

  addComment: (x, y, text) => {
    const id = `comment-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const comment: CanvasComment = {
      id,
      x,
      y,
      text,
      author: 'You',
      createdAt: new Date().toISOString(),
      resolved: false,
      replies: []
    };
    set((state) => ({
      comments: [...state.comments, comment],
      activeCommentId: id,
      activeTool: 'select',
      isSaved: false
    }));
    return id;
  },

  addCommentReply: (commentId, text) => {
    set((state) => ({
      comments: state.comments.map(c => c.id === commentId ? {
        ...c,
        replies: [...c.replies, {
          id: `reply-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          text,
          author: 'You',
          createdAt: new Date().toISOString()
        }]
      } : c),
      isSaved: false
    }));
  },

  toggleCommentResolved: (commentId) => {
    set((state) => ({
      comments: state.comments.map(c => c.id === commentId ? { ...c, resolved: !c.resolved } : c),
      isSaved: false
    }));
  },

  deleteComment: (commentId) => {
    set((state) => ({
      comments: state.comments.filter(c => c.id !== commentId),
      activeCommentId: state.activeCommentId === commentId ? null : state.activeCommentId,
      isSaved: false
    }));
  }
}));

// ---- automatic undo history -----------------------------------------------
// A snapshot is taken once the document has been still for a moment (or the
// mouse is let go), and never while a mouse button is down - so a whole drag or resize is one step, and so
// is a burst of typing.
const HISTORY_LIMIT = 200;
// While an AI reply edits the document, no steps are recorded; it ends with
// one, so Ctrl+Z takes the whole reply back. (Declared with var: pushHistory
// above reads it.)
var historyHold = false;
// Sizes the page measures and writes back - a frame hugging its contents,
// a child filling its row, text sizing itself, a group fitting round what is
// in it - are not edits. They go into the step that caused them; otherwise
// Ctrl+Z restored the step before, the page measured again, and that new
// "change" put it straight back - undo looked broken.
export const measured = (write: () => void) => {
  const b = useProjectStore.getState();
  const top = b.history[b.historyIndex];
  const clean = top && top.frames === b.frames && top.elements === b.elements && top.sections === b.sections;
  write();
  const a = useProjectStore.getState();
  if (!clean || (a.frames === b.frames && a.elements === b.elements && a.sections === b.sections)) return;
  const history = a.history.slice();
  history[a.historyIndex] = { frames: a.frames, sections: a.sections, elements: a.elements };
  useProjectStore.setState({ history });
};
export const holdHistory = (on: boolean) => {
  if (on) { useProjectStore.getState().pushHistory(); historyHold = true; }
  else { historyHold = false; useProjectStore.getState().pushHistory(); }
};
let historyTimer: ReturnType<typeof setTimeout> | undefined;
let pointerDown = false;
const scheduleHistory = () => {
  clearTimeout(historyTimer);
  if (!pointerDown) historyTimer = setTimeout(() => useProjectStore.getState().pushHistory(), 300);
};
useProjectStore.subscribe((s, prev) => {
  if (s.frames !== prev.frames || s.elements !== prev.elements || s.sections !== prev.sections) scheduleHistory();
});
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { pointerDown = true; clearTimeout(historyTimer); }, true);
  // letting go ends a gesture (a drag, a scrub): that is a step, right away
  window.addEventListener('pointerup', () => {
    pointerDown = false;
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => useProjectStore.getState().pushHistory(), 0);
  }, true);
}

// ---- draft: unsaved work survives a reload or a crash ---------------------
// Saving is Ctrl+S, but the window can reload under you (a dev-server update,
// a crash), and that used to take everything since the last save with it.
// Every change is kept here and picked up at startup (getInitialProjectData).
let draftTimer: ReturnType<typeof setTimeout> | undefined;
const writeDraft = () => {
  clearTimeout(draftTimer);
  try {
    const s = useProjectStore.getState();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ isSaved: s.isSaved, data: s.exportProjectData() }));
  } catch { /* storage full or blocked: the last save still stands */ }
};
useProjectStore.subscribe((s, p) => {
  if (s.frames !== p.frames || s.elements !== p.elements || s.sections !== p.sections || s.variables !== p.variables ||
      s.comments !== p.comments || s.prototypeFlows !== p.prototypeFlows || s.guides !== p.guides ||
      s.isSaved !== p.isSaved || s.projectId !== p.projectId || s.projectName !== p.projectName) {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraft, 500);
  }
});
if (typeof window !== 'undefined') window.addEventListener('pagehide', writeDraft);
