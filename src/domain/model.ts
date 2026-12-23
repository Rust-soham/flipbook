// The nouns: what a board is made of. Saved to disk exactly as described here.
export type Point = [number, number];
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Zoom and scroll, the way Excalidraw counts them. */
export interface View {
  x: number;
  y: number;
  z: number;
}

/** A GIF, video or site on the board. `src` is a file of ours for images and videos, and the site's player for frames. */
export interface Media {
  kind: "image" | "video" | "frame";
  src: string;
  url?: string;
  site?: string;
  title?: string | null;
  aspect?: number | null;
  /** Natural width of an image, in px. */
  w?: number;
  poster?: string | null;
  /** Set until the site has said how tall its post is. */
  fit?: boolean;
}
/** A picture or GIF that is part of the drawing itself, so other things can be drawn over it. */
export interface Picture {
  /** Its name in the media folder, which is also its `fileId`. */
  file: string;
  type: string;
  w: number;
  h: number;
}
/** A link a script asked for. The server swaps it for Media before anything reaches the board. */
export interface PendingMedia {
  url: string;
  pending: true;
  auto: boolean;
}

export type ElType =
  | "rectangle"
  | "ellipse"
  | "diamond"
  | "text"
  | "arrow"
  | "line"
  | "freedraw"
  | "image"
  | "embeddable"
  | "frame";
export interface Binding {
  elementId: string;
  focus?: number;
  gap?: number;
}
/** One Excalidraw element. Fields that only some types have are optional, because edits treat all types alike. */
export interface El extends Box {
  id: string;
  type: ElType;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
  strokeStyle: string;
  roughness: number;
  opacity: number;
  groupIds: string[];
  frameId: string | null;
  roundness: { type: number; value?: number } | null;
  seed: number;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  boundElements: { id: string; type: string }[] | null;
  updated: number;
  link: string | null;
  locked: boolean;
  index?: string | null;
  customData?: {
    /** Where a picture was found. */
    source?: string;
    embed?: Media | PendingMedia;
    /** The library drawing this is a part of. */
    stamp?: string;
  };
  text?: string;
  originalText?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: string;
  verticalAlign?: string;
  lineHeight?: number;
  autoResize?: boolean;
  containerId?: string | null;
  points?: Point[];
  pressures?: number[];
  simulatePressure?: boolean;
  lastCommittedPoint?: Point | null;
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  elbowed?: boolean;
  fileId?: string | null;
  /** The part of an image to show, when the person cut it. */
  crop?: unknown;
}

export type Order = "sequence" | "together";
/** The pointer passing over a part of the board, along a path. */
export interface Gesture extends Slot {
  path: Point[];
}
/** When a change starts and how long it takes, as fractions of its step. */
export interface Slot {
  at: number;
  dur: number;
}
export interface Step {
  id: string;
  scene: string;
  name: string;
  dur: number;
  order: Order;
  bends: Record<string, { x: number; y: number }>;
  timing: Record<string, Slot>;
  camera: Box | null;
  elements: El[];
  /** Set when a hand explains this step. Holds what it points at; the rest it does by itself. */
  pointer?: Gesture[];
}
export interface Scene {
  id: string;
  name: string;
  folder: string | null;
}
export interface Folder {
  id: string;
  name: string;
}
/** A voice recording, and the moment each step was reached in it. */
export interface Take {
  file: string;
  dur: number;
  marks: { step: string; at: number }[];
}
export type Files = Record<string, { id: string } & Record<string, unknown>>;
export interface Board {
  folders: Folder[];
  scenes: Scene[];
  steps: Step[];
  files: Files;
  look?: "dark";
  takes?: Record<string, Take>;
}

/** New versions of some elements of one step. */
export interface Patch {
  stepId: string;
  elements: El[];
}
/** What a removal takes away, which is also what brings it back. */
export interface Removed {
  folders?: Folder[];
  scenes?: Scene[];
  steps?: Step[];
  /** Where in the list of canvases, or in its canvas, it was. */
  sceneAt?: number;
  stepAt?: number;
}

/** An element as an agent describes it. */
export interface Draft {
  id?: string;
  type: "rectangle" | "ellipse" | "diamond" | "text" | "arrow" | "line" | "embed" | "image";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  url?: string;
  embed?: Media | PendingMedia;
  fontSize?: number;
  color?: string;
  fill?: string;
  dashed?: boolean;
  strokeWidth?: number;
  opacity?: number;
  /** Turned clockwise, in degrees. */
  tilt?: number;
  /** For an image: the name of its file, and where it was found. */
  fileId?: string;
  source?: string;
  from?: string;
  to?: string;
  points?: Point[];
}
export interface Edits {
  create?: Draft[];
  update?: (Partial<Omit<Draft, "type">> & { id: string })[];
  remove?: string[];
}
