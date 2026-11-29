// Renders one page of a PDF to PNG with macOS PDFKit (no install needed):
//   osascript -l JavaScript .claude/skills/media-page-stills/scripts/pdfpage.js <file.pdf> <page number> <out.png>
ObjC.import("AppKit");
ObjC.import("Quartz");

function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  const page = doc.pageAtIndex(parseInt(argv[1], 10) - 1);
  const box = page.boundsForBox(0);
  const width = 1600;
  const image = page.thumbnailOfSizeForBox($.NSMakeSize(width, (width * box.size.height) / box.size.width), 0);
  const rep = $.NSBitmapImageRep.imageRepWithData(image.TIFFRepresentation);
  rep.representationUsingTypeProperties(4, $()).writeToFileAtomically(argv[2], true);
  return `pages ${doc.pageCount}`;
}
