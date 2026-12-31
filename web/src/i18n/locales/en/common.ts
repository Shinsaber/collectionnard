import type fr from "../fr/common";

const en: typeof fr = {
  actions: "Actions",
  add: "Add",
  back: "Back",
  cancel: "Cancel",
  close: "Close",
  loadError: {
    failed: "Loading failed",
    notFound: "Not found",
    retry: "Try again",
  },
  closeGuard: {
    message: "Close without finishing? What you chose or entered will be lost.",
    close: "Close",
  },
  // Page quittée avec une saisie non enregistrée (useLeaveGuard).
  leaveGuard: {
    message: "Leave without saving your changes?",
    unsent: "Leave without sending this text? It will be lost.",
    leave: "Leave",
    unsaved: "Unsaved changes",
  },
  confirm: "Confirm",
  confirmation: "Confirmation",
  cover: "Cover",
  create: "Create",
  delete: "Delete",
  description: "Description",
  edit: "Edit",
  loading: "Loading…",
  // Colon: the space before it is French only (audit Q-061).
  labelled: "{label}: {value}",
  colon: "{label}:",
  name: "Name",
  no: "No",
  none: "None",
  noChoice: "No matching choice",
  save: "Save",
  search: "Search",
  type: "Type",
  yes: "Yes",
  error: "Error",
  enlarge: "Enlarge: {name}",
  // Barcode scanner (lot M2)
  scan: {
    button: "Scan a barcode",
    title: "Scan a barcode",
    preview: "Camera preview",
    hint: "Aim at the barcode (ISBN, EAN…): it is read automatically. If it stays unreadable, take a photo of it.",
    detected: "Code read: {code}",
    torchOn: "Turn the light on",
    torchOff: "Turn the light off",
    fromPhoto: "From a photo",
    noCamera: "No camera available: use “From a photo”.",
    denied:
      "Camera access denied: allow it in the browser, or use “From a photo”.",
    unsupported: "Barcode reading is not available in this browser.",
    failed: "Barcode reading failed",
    nothingFound: "No readable barcode in this image.",
  },
  // Reading printed text (lot M6): back cover, back of a box…
  textScan: {
    button: "Read a text",
    buttonFor: "Read a text: {field} ({lang})",
    title: "Read a text – {field}",
    intro:
      "Take a photo of the printed text, then crop it. It is read on this device: the photo is neither sent nor kept.",
    takePhoto: "Take a photo",
    chooseImage: "Choose an image",
    cameraHint:
      "Come close enough for the text to be sharp, without glare, then shoot.",
    cropReason:
      "Crop the text to read, and nothing else: a price, barcode or pictures would get in the way.",
    loading: "Loading text reading…",
    reading: "Reading {n} of 2…",
    done: "Text read: check it before inserting it.",
    empty: "No text read in this area. Try a sharper photo or a tighter crop.",
    result: "Text read ({lang})",
    otherReading: "See the other reading",
    firstReading: "Back to the first reading",
    otherPhoto: "Another photo",
    replace: "Replace",
    append: "Add after",
    insert: "Insert",
    publisher:
      "A publisher's text? It belongs in “{field}”, outside the catalogue licence.",
    toPublisher: "Put it in “{field}”",
    failed: "Text reading failed",
    retry: "Try again",
    closeGuard: "Close without inserting the text read?",
  },
  // Full-screen viewer (v0.4.0 feedback)
  viewer: {
    title: "Image in full",
    tools: "Viewer tools",
    counter: "{n} / {total}",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit to screen",
    rotateLeft: "Rotate left",
    rotateRight: "Rotate right",
    previous: "Previous image",
    next: "Next image",
  },
};

export default en;
