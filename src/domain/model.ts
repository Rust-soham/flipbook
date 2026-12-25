/**
 * The nouns: what a board is made of. Saved to disk exactly as described here.
 * @module
 */
/** x, y. In the points of a line, counted from the corner of its element. */
export type Point = [number, number];
/** A place on the board. x and y are its top left corner. */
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

/** The kinds of Excalidraw element that a board uses. */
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
/** The end of an arrow, attached to a shape. */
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

/** Do the new things in a step come one by one, or all at once? */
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
/** One drawing in a canvas. What differs from the step before it is what gets animated. */
export interface Step {
  id: string;
  /** The canvas it belongs to. */
  scene: string;
  /** The caption while presenting. */
  name: string;
  /** In ms. */
  dur: number;
  order: Order;
  /** How far the middle of a path is pulled aside, by the id of what moves. */
  bends: Record<string, { x: number; y: number }>;
  /** When a change happens, by element id. What is not listed follows the automatic order. */
  timing: Record<string, Slot>;
  /** What the audience sees. null shows the whole canvas. */
  camera: Box | null;
  elements: El[];
  /** Set when a hand explains this step. Holds what it points at; the rest it does by itself. */
  pointer?: Gesture[];
}
/** A canvas: one diagram, told in steps. The page calls it a canvas; the saved file says scene. */
export interface Scene {
  id: string;
  name: string;
  folder: string | null;
}
/** Canvases that play as one explanation: its own first, then those of the folders inside it. */
export interface Folder {
  id: string;
  name: string;
  /** The folder this one is in. */
  parent: string | null;
}
/** A voice recording, and the moment each step was reached in it. */
export interface Take {
  file: string;
  dur: number;
  marks: { step: string; at: number }[];
}
/** Excalidraw's pictures, by file id. For ours, `dataURL` is only an address in the media folder. */
export type Files = Record<string, { id: string } & Record<string, unknown>>;
/** All there is. This is what `boards/main.json` holds. */
export interface Board {
  folders: Folder[];
  scenes: Scene[];
  /** All steps of all canvases, in the order of the canvases. */
  steps: Step[];
  files: Files;
  /** Set once the colours suit the dark page. Older boards are moved over when they are opened. */
  look?: "dark";
  /** Voice recordings, by the id of a canvas or folder. */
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
/** Changes to one step, as an agent describes them. */
export interface Edits {
  create?: Draft[];
  update?: (Partial<Omit<Draft, "type">> & { id: string })[];
  remove?: string[];
}
