/* CanvasKit: one canvas for every board in AIVideo. Read the notes at the top of CanvasStage.tsx before adopting it. */
export {
  CanvasStage, isObjKey, useCkSelected, useCkSelection,
  type CanvasStageHandle, type CanvasStageProps, type MenuEntry, type Peer,
} from './CanvasStage';
export { ClipOver } from './Objects';
export { canvasSettings, useCanvasSettings, type CanvasSettings } from './settings';
export { IslandButton, IslandPopover, keepCanvasFocus, usePopover, type AddMenuItem, type Tool } from './Island';
export type { LayerEntry } from './Layers';
export { CkIcon } from './icons';
export {
  readBoard, writeBoard, uid, union, fitCam, clamp, measureImage, objLabel, KIND_NAME, STAMPS, roughRect, intersects, grow,
  type BoardObject, type Cam, type CommentObj, type ImageObj, type Insets, type Point, type Rect, type StickyObj, type TextObj,
} from './board';
