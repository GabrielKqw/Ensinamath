export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

// Width is measured in board units, so it scales with the stroke.
export type StrokeStyle =
  | { readonly tool: "pen"; readonly color: string; readonly width: number }
  | { readonly tool: "eraser"; readonly width: number };

export interface Stroke {
  readonly id: string;
  // Older drafts have no gesture ID. New segments share it within a gesture.
  readonly gestureId?: string;
  readonly points: readonly [Point, ...Point[]];
  readonly style: StrokeStyle;
}

export interface WhiteboardDraft {
  readonly questionId: string;
  readonly size: Size;
  // Replay in order: an eraser stroke affects marks drawn before it.
  readonly strokes: readonly Stroke[];
}
