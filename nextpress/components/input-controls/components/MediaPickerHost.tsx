"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import FilePickerModal from "./FilePickerModal";
import GalleryModal from "./GalleryModal";

export interface FilePickRequest {
  mediaTypes: string[];
  onPick: (value: PickedMedia) => void;
}

export interface GalleryPickRequest {
  mediaTypes: string[];
  minItems?: number;
  maxItems?: number;
  value: PickedMedia[];
  onApply: (value: PickedMedia[] | undefined) => void;
}

interface PickerState {
  host: string | null;
  file?: { request: FilePickRequest; open: boolean };
  gallery?: { request: GalleryPickRequest; open: boolean };
}

let state: PickerState = { host: null };
const listeners = new Set<() => void>();

function update(patch: Partial<PickerState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => state;

export function pickFile(request: FilePickRequest) {
  update({ file: { request, open: true } });
}

export function pickGallery(request: GalleryPickRequest) {
  update({ gallery: { request, open: true } });
}

function closeFile() {
  if (state.file) update({ file: { ...state.file, open: false } });
}

function closeGallery() {
  if (state.gallery) update({ gallery: { ...state.gallery, open: false } });
}

// Every media control renders one. The first to mount becomes the host and
// renders the only modal of each kind; the rest render nothing. A modal mounts
// on its first request and is only hidden after that.
export default function MediaPickerHost() {
  const id = useId();
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  const claimable = current.host === null;

  useEffect(() => {
    if (claimable) update({ host: id });
  }, [claimable, id]);

  useEffect(
    () => () => {
      if (state.host === id) update({ host: null, file: undefined, gallery: undefined });
    },
    [id]
  );

  if (current.host !== id) return null;
  const { file, gallery } = current;

  return (
    <>
      {file && (
        <FilePickerModal
          open={file.open}
          mediaTypes={file.request.mediaTypes}
          onPick={(picked) => {
            file.request.onPick(picked);
            closeFile();
          }}
          onClose={closeFile}
        />
      )}
      {gallery && (
        <GalleryModal
          open={gallery.open}
          mediaTypes={gallery.request.mediaTypes}
          minItems={gallery.request.minItems}
          maxItems={gallery.request.maxItems}
          value={gallery.request.value}
          onApply={(chosen) => {
            gallery.request.onApply(chosen);
            closeGallery();
          }}
          onClose={closeGallery}
        />
      )}
    </>
  );
}
