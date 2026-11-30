import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix,
  type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import type { CompletedWorkoutReport, WorkoutReportExercise, WorkoutReportSet } from './completedWorkoutReport';
import { highlightedWorkoutMuscleRegions, WORKOUT_MUSCLE_GEOMETRY_SIZE } from './workoutMuscleGeometry';

export type WorkoutPdfRaster = { data: Uint8Array | string; format: 'png' | 'jpg' };
/** Rendered, resized report artwork only; no source or playback URLs. */
export type WorkoutPdfArtwork = {
  front?: Uint8Array | string; back?: Uint8Array | string;
  exerciseThumbnails?: Readonly<Record<string, WorkoutPdfRaster>>;
  muscleBadges?: Readonly<Record<string, WorkoutPdfRaster>>;
};
const W = 595.28, H = 841.89, M = 40, INNER = W - M * 2, FLOOR = 48;
const palette = { ink: rgb(0.09, 0.13, 0.19), muted: rgb(0.36, 0.40, 0.46), copper: rgb(0.79, 0.28, 0.11),
  line: rgb(0.85, 0.88, 0.90), paper: rgb(0.96, 0.97, 0.98), green: rgb(0.10, 0.40, 0.25), red: rgb(0.69, 0.17, 0.17), blue: rgb(0.09, 0.39, 0.85) };
const zoneColors = [rgb(0.09, 0.39, 0.85), rgb(0.14, 0.48, 0.29), rgb(0.57, 0.38, 0), rgb(0.70, 0.31, 0.07), rgb(0.73, 0.19, 0.28)];

/** The renderer is platform independent, so its actual pages can be reviewed in Node. */
export async function renderCompletedWorkoutPdf(report: CompletedWorkoutReport, artwork: WorkoutPdfArtwork = {}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle(`${report.title} - Workout record`); document.setAuthor('SpiceStrong'); document.setCreator('SpiceStrong');
  const regular = await document.embedFont(StandardFonts.Helvetica), bold = await document.embedFont(StandardFonts.HelveticaBold);
  const characters = new Set(regular.getCharacterSet());
  let usedTextFallback = false;
  const safe = (value: string) => Array.from(String(value).normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00a0\u202f]/g, ' ').replace(/\t/g, '  ').replace(/↑/g, ' up ').replace(/↓/g, ' down '))
    .map(character => {
      if (character === '\n' || characters.has(character.codePointAt(0)!)) return character;
      usedTextFallback = true; return '?';
    }).join('');
  const images: Partial<Record<'front' | 'back', PDFImage>> = {};
  for (const view of ['front', 'back'] as const) if (report.muscles.length && artwork[view]) {
    images[view] = await document.embedPng(artwork[view]!);
  }
  const embedRasters = async (sources: Readonly<Record<string, WorkoutPdfRaster>> | undefined) => {
    const embedded = new Map<string, PDFImage>();
    for (const [key, raster] of Object.entries(sources ?? {})) {
      embedded.set(key, await (raster.format === 'jpg' ? document.embedJpg(raster.data) : document.embedPng(raster.data)));
    }
    return embedded;
  };
  const exerciseImages = await embedRasters(artwork.exerciseThumbnails);
  const muscleBadges = await embedRasters(artwork.muscleBadges);
  let page: PDFPage, y: number;
  const write = (text: string, x: number, baseline: number, size = 10, font = regular, color = palette.ink) =>
    page.drawText(safe(text), { x, y: baseline, size, font, color });
  const lines = (value: string, width: number, size: number, font: PDFFont = regular): string[] => {
    const output: string[] = [];
    for (const paragraph of safe(value).split('\n')) {
      if (!paragraph) { output.push(''); continue; }
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) { line = candidate; continue; }
        if (line) { output.push(line); line = ''; }
        let chunk = '';
        for (const letter of word) {
          if (chunk && font.widthOfTextAtSize(chunk + letter, size) > width) { output.push(chunk); chunk = ''; }
          chunk += letter;
        }
        line = chunk;
      }
      if (line) output.push(line);
    }
    return output;
  };
  const newPage = () => {
    page = document.addPage([W, H]);
    page.drawRectangle({ x: 0, y: H - 77, width: W, height: 77, color: palette.ink });
    write('Spice', M, H - 45, 23, bold, rgb(1, 0.48, 0.26)); write('Strong', M + 60, H - 45, 23, bold, rgb(1, 1, 1));
    write('WORKOUT RECORD', W - M - 126, H - 39, 9, bold, rgb(1, 1, 1));
    write(report.kind === 'running' ? 'RUN / WALK' : 'STRENGTH TRAINING', W - M - 126, H - 54, 7.5, regular, rgb(0.77, 0.81, 0.87));
    y = H - 105;
  };
  const ensure = (height: number) => { if (y - height < FLOOR) newPage(); };
  const paragraph = (value: string, size = 10, color = palette.muted, width = INNER, x = M, font = regular) => {
    const textLines = lines(value, width, size, font);
    for (const line of textLines) { ensure(size * 1.5); write(line, x, y - size, size, font, color); y -= size * 1.5; }
  };
  const heading = (text: string, space = 42) => {
    ensure(space); y -= 12; write(text, M, y - 16, 16, bold); y -= 29;
  };
  const metricGrid = (metrics: { label: string; value: string }[], columns: number) => {
    const gap = 10, width = (INNER - gap * (columns - 1)) / columns, cell = 64;
    for (let start = 0; start < metrics.length; start += columns) {
      ensure(cell + 10);
      metrics.slice(start, start + columns).forEach((metric, index) => {
        const x = M + index * (width + gap);
        page.drawRectangle({ x, y: y - cell, width, height: cell, color: palette.paper, borderColor: palette.line, borderWidth: 0.7 });
        const valueLines = lines(metric.value, width - 20, 16, bold);
        valueLines.slice(0, 2).forEach((line, lineIndex) => write(line, x + 10, y - 24 - lineIndex * 17, 16, bold, palette.copper));
        write(metric.label, x + 10, y - cell + 10, 8, bold, palette.muted);
      });
      y -= cell + 10;
    }
  };
  const anatomy = (muscles: string[], view: 'front' | 'back', x: number, bottom: number, size: number) => {
    if (!images[view]) return;
    page.drawImage(images[view]!, { x, y: bottom, width: size, height: size });
    const scale = size / WORKOUT_MUSCLE_GEOMETRY_SIZE;
    for (const region of highlightedWorkoutMuscleRegions(muscles, view)) for (const path of region.paths) {
      const draw = () => page.drawSvgPath(path, { x, y: bottom + size, scale, color: palette.blue, opacity: 0.60,
        borderColor: palette.blue, borderWidth: 0.45, borderOpacity: 0.85 });
      draw();
      if (region.mirrored) { page.pushOperators(pushGraphicsState(), concatTransformationMatrix(-1, 0, 0, 1, 2 * x + size, 0)); draw(); page.pushOperators(popGraphicsState()); }
    }
  };
  const containedImage = (image: PDFImage, x: number, bottom: number, width: number, height: number) => {
    const scale = Math.min(width / image.width, height / image.height);
    const imageWidth = image.width * scale, imageHeight = image.height * scale;
    page.drawImage(image, { x: x + (width - imageWidth) / 2, y: bottom + (height - imageHeight) / 2, width: imageWidth, height: imageHeight });
  };
  const exerciseThumbnail = (exercise: WorkoutReportExercise, x: number, bottom: number) => {
    const image = exercise.imageKey ? exerciseImages.get(exercise.imageKey) : undefined;
    const badge = exercise.muscleKey ? muscleBadges.get(exercise.muscleKey) : undefined;
    if (!exercise.imageKey) return;
    page.drawRectangle({ x, y: bottom, width: 134, height: 100, color: rgb(0.925, 0.925, 0.914), borderColor: palette.line, borderWidth: 0.7 });
    if (image) containedImage(image, x + 3, bottom + 3, 128, 94);
    else write('Thumbnail unavailable', x + 13, bottom + 47, 8, regular, palette.muted);
    if (badge) {
      const badgeX = x + 98, badgeY = bottom + 4;
      page.drawRectangle({ x: badgeX, y: badgeY, width: 32, height: 32, color: rgb(1, 1, 1), borderColor: palette.line, borderWidth: 0.8 });
      containedImage(badge, badgeX + 2, badgeY + 2, 28, 28);
    }
  };

  newPage();
  paragraph(report.title || 'Completed workout', 23, palette.ink, INNER, M, bold); y -= 6;
  paragraph(`Started: ${report.started}`, 9);
  paragraph(`Finished: ${report.finished}`, 9); y -= 6;
  paragraph(report.endedEarly ? 'Finished for today - some exercises were left incomplete.' : 'Completed workout', 9, report.endedEarly ? palette.copper : palette.green);
  y -= 12;
  if (report.muscles.length && images.front && images.back) {
    const names = lines(report.muscles.join(' / '), INNER, 9);
    ensure(275 + names.length * 14); heading('Muscles trained');
    const panelWidth = (INNER - 14) / 2, figure = 172, panelHeight = 195;
    for (const [index, view] of (['front', 'back'] as const).entries()) {
      const x = M + index * (panelWidth + 14);
      page.drawRectangle({ x, y: y - panelHeight, width: panelWidth, height: panelHeight, color: palette.paper, borderColor: palette.line, borderWidth: 0.7 });
      anatomy(report.muscles, view, x + (panelWidth - figure) / 2, y - figure - 3, figure);
      write(view.toUpperCase(), x + 12, y - panelHeight + 10, 8, bold, palette.blue);
    }
    y -= panelHeight + 10; paragraph(report.muscles.join(' / '), 9); y -= 4;
  } else if (report.muscles.length) {
    heading('Muscles trained', 65); paragraph(report.muscles.join(' / '), 10); y -= 6;
  }

  metricGrid(report.metrics, report.kind === 'running' ? 2 : 4);
  if (report.kind === 'strength') {
    paragraph('Load volume uses recorded weight x reps. Load per minute includes elapsed rest. Per-hand loads are counted as entered.', 8); y -= 5;
  }
  if (report.heartRate) {
    ensure(254); heading('Heart rate summary');
    const heart = report.heartRate;
    metricGrid([{ label: 'Average heart rate', value: Number.isFinite(heart.averageHeartRate) ? `${Math.round(heart.averageHeartRate!)} BPM` : '-' },
      { label: 'Peak heart rate', value: Number.isFinite(heart.maxHeartRate) ? `${Math.round(heart.maxHeartRate!)} BPM` : '-' }], 2);
    paragraph(`Time in zones${heart.heartRateZonesEstimated ? ' - age-based estimates' : ''}`, 9, palette.ink);
    const zones = Array.isArray(heart.heartRateZoneMinutes) && heart.heartRateZoneMinutes.length === 5
      && heart.heartRateZoneMinutes.every(value => Number.isFinite(value) && value >= 0 && value <= 1440) ? heart.heartRateZoneMinutes : undefined;
    const total = zones?.reduce((sum, value) => sum + value, 0) ?? 0;
    for (let index = 0; index < 5; index++) {
      ensure(23); const minutes = zones?.[index], maximum = heart.estimatedMaxHeartRate;
      const range = maximum !== undefined && Number.isFinite(maximum) && maximum >= 100 && maximum <= 240
        ? `${Math.ceil(maximum * (5 + index) / 10)}${index === 4 ? '+' : `-${Math.ceil(maximum * (6 + index) / 10) - 1}`} BPM` : 'Range not recorded';
      write(`Zone ${index + 1}`, M, y - 12, 9, bold); write(range, M + 48, y - 12, 8, regular, palette.muted);
      const barX = M + 177, barWidth = INNER - 262;
      page.drawRectangle({ x: barX, y: y - 13, width: barWidth, height: 5, color: palette.line });
      if (minutes !== undefined && total > 0) page.drawRectangle({ x: barX, y: y - 13, width: barWidth * minutes / total, height: 5, color: zoneColors[index] });
      write(minutes === undefined ? '-' : workoutZoneDuration(minutes), W - M - 69, y - 12, 9, bold); y -= 23;
    }
    if (!zones) paragraph('Zone times were not recorded for this workout.', 8);
    else if (!total) paragraph('No time recorded in these zones. Readings below Zone 1 are not included.', 8);
    y -= 5;
  }
  if (report.running) {
    heading('Run / walk intervals', 130);
    metricGrid([{ label: 'Running time', value: report.running.run }, { label: 'Recovery time', value: report.running.recovery }], 2);
    report.running.intervals.forEach((interval, index) => {
      ensure(24); page.drawLine({ start: { x: M, y: y - 20 }, end: { x: W - M, y: y - 20 }, color: palette.line, thickness: 0.5 });
      write(`${index + 1}. ${interval.label}`, M + 5, y - 13, 10); write(interval.duration, W - M - 91, y - 13, 10, bold); y -= 25;
    });
    if (report.running.feedback) {
      heading('Your run feedback', 80);
      paragraph(`Effort: ${report.running.feedback.effort}. Pain: ${report.running.feedback.pain}. Extra recovery: ${report.running.feedback.recovery}.`, 10);
    }
  }

  const routineStatus = (title: string, summary: NonNullable<CompletedWorkoutReport['warmup']>) => {
    ensure(53);
    const status = summary.status;
    page.drawRectangle({ x: M, y: y - 39, width: INNER, height: 39, color: palette.paper, borderColor: palette.line, borderWidth: 0.7 });
    write(title, M + 12, y - 24, 12, bold);
    write(status, M + 152, y - 24, 10, bold, status === 'Completed' ? palette.green : status === 'Skipped' ? palette.muted : palette.copper);
    y -= 53;
  };
  if (report.warmup) {
    // Warm-up belongs to the exercise section, never the tail of the first
    // summary page. Reserve room for the first strength card as well.
    const first = report.exercises[0];
    const firstCard = first ? Math.max(330, 170 + Math.min(first.sets.length, 5) * 40) : 0;
    ensure(53 + 42 + firstCard);
    if (document.getPageCount() === 1) newPage();
    routineStatus('Warm-up', report.warmup);
  }
  if (report.exercises.length) {
    const setRowHeight = (row: WorkoutReportSet) => Math.max(23, Math.max(lines(row.effort, 154, 9).length, lines(row.load, 174, 9).length) * 12 + 10);
    const exerciseLayout = (exercise: WorkoutReportExercise) => {
      const textWidth = exercise.imageKey ? INNER - 176 : INNER - 24;
      const nameLines = lines(exercise.title, textWidth, 13, bold), detailLines = lines(`${exercise.muscle} / ${exercise.equipment}`, textWidth, 9);
      const headerHeight = Math.max(exercise.imageKey ? 118 : 70, 35 + nameLines.length * 16 + detailLines.length * 13);
      const reservedRows = exercise.sets.slice(0, exercise.sets.length <= 5 ? exercise.sets.length : 2).reduce((sum, row) => sum + setRowHeight(row), 0);
      const startHeight = (showStage: boolean) => headerHeight + 9 + (showStage ? 23 : 0) + (exercise.comparedWith ? 18 : 0)
        + (exercise.sets.length ? 22 + reservedRows + 10 : 23) + 12;
      return { nameLines, detailLines, headerHeight, startHeight };
    };
    // Keep the section title and optional comparison note with the first card.
    heading('Exercise details', 42 + exerciseLayout(report.exercises[0]).startHeight(true) + (report.comparisonUnavailable ? 20 : 0));
    if (report.comparisonUnavailable) { paragraph('Previous-session comparisons were unavailable when this report was shared.', 8); y -= 8; }
    let previousStage = '';
    for (const exercise of report.exercises) {
      const { nameLines, detailLines, headerHeight, startHeight } = exerciseLayout(exercise);
      ensure(startHeight(previousStage !== exercise.stage));
      if (previousStage !== exercise.stage) { paragraph(exercise.stage.toUpperCase(), 9, palette.copper, INNER, M, bold); y -= 9; previousStage = exercise.stage; }
      page.drawRectangle({ x: M, y: y - headerHeight, width: INNER, height: headerHeight, color: palette.paper, borderColor: palette.line, borderWidth: 0.7 });
      let headerY = y - 19;
      nameLines.forEach(line => { write(line, M + 12, headerY, 13, bold); headerY -= 16; });
      detailLines.forEach(line => { write(line, M + 12, headerY, 9, regular, palette.muted); headerY -= 13; });
      const statusColor = exercise.status === 'Completed' ? palette.green : exercise.status === 'Skipped' ? palette.muted : palette.copper;
      write(exercise.status, M + 12, headerY - 4, 9, bold, statusColor);
      exerciseThumbnail(exercise, W - M - 146, y - 109);
      y -= headerHeight + 9;
      if (exercise.comparedWith) { paragraph(`Compared with ${exercise.comparedWith}`, 8); y -= 5; }
      if (exercise.sets.length) {
        const tableHeading = () => {
          ensure(39); page.drawRectangle({ x: M, y: y - 22, width: INNER, height: 22, color: palette.ink });
          ['SET', 'REPS / TIME', 'LOAD', 'PROGRESS'].forEach((label, index) => write(label, M + [10, 58, 223, 407][index], y - 14, 7.5, bold, rgb(1, 1, 1))); y -= 22;
        };
        tableHeading();
        for (const row of exercise.sets) {
          const effortLines = lines(row.effort, 154, 9), loadLines = lines(row.load, 174, 9);
          const rowHeight = setRowHeight(row);
          if (y - rowHeight < FLOOR) { newPage(); paragraph(`${exercise.title} - continued`, 11, palette.ink, INNER, M, bold); y -= 9; tableHeading(); }
          page.drawRectangle({ x: M, y: y - rowHeight, width: INNER, height: rowHeight, color: row.number % 2 ? palette.paper : rgb(1, 1, 1) });
          write(String(row.number), M + 10, y - 15, 9, bold);
          const trendColor = (trend?: string) => trend === 'up' ? palette.green : trend === 'down' ? palette.red : palette.ink;
          effortLines.forEach((line, index) => write(line, M + 58, y - 15 - index * 12, 9, regular, trendColor(row.effortTrend)));
          loadLines.forEach((line, index) => write(line, M + 223, y - 15 - index * 12, 9, regular, trendColor(row.weightTrend)));
          write(row.progress, M + 407, y - 15, 8.5, bold, trendColor(row.trend)); y -= rowHeight;
        }
        y -= 9;
      } else paragraph(exercise.status === 'Completed' ? 'Exercise completed without recording set details.' : 'No sets recorded.', 9);
      if (exercise.notes.length) { y -= 3; paragraph('CONFIRMED WORKOUT NOTES', 7.5, palette.copper, INNER, M, bold);
        exercise.notes.forEach(note => { paragraph(note, 9, palette.ink); y -= 5; }); }
      y -= 14;
    }
  }
  if (report.cooldown) routineStatus('Cooldown', report.cooldown);
  if (usedTextFallback) {
    y -= 6; paragraph('Some characters use a simple display fallback. The original text is preserved in the attached workout record.', 8);
    await document.attach(utf8Bytes(JSON.stringify(report, null, 2)), 'original-workout-record.json', {
      mimeType: 'application/json', description: 'Original workout report text, including characters not supported by the display font.',
    });
  }
  const pages = document.getPages();
  pages.forEach((sheet, index) => {
    sheet.drawLine({ start: { x: M, y: 35 }, end: { x: W - M, y: 35 }, color: palette.line, thickness: 0.6 });
    sheet.drawText('Personal workout record / SpiceStrong', { x: M, y: 22, size: 7.5, font: regular, color: palette.muted });
    sheet.drawText(`${index + 1} / ${pages.length}`, { x: W - M - 30, y: 22, size: 7.5, font: bold, color: palette.muted });
  });
  return document.save({ useObjectStreams: true, objectsPerTick: 40 });
}

function workoutZoneDuration(minutes: number): string {
  const total = Math.round(minutes * 60), seconds = total % 60;
  return seconds ? `${Math.floor(total / 60)}m ${seconds}s` : `${Math.floor(total / 60)} min`;
}

function utf8Bytes(value: string): Uint8Array {
  const bytes: number[] = [];
  for (const character of value) {
    let code = character.codePointAt(0)!;
    if (code >= 0xD800 && code <= 0xDFFF) code = 0xFFFD;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xC0 | code >> 6, 0x80 | code & 0x3F);
    else if (code < 0x10000) bytes.push(0xE0 | code >> 12, 0x80 | code >> 6 & 0x3F, 0x80 | code & 0x3F);
    else bytes.push(0xF0 | code >> 18, 0x80 | code >> 12 & 0x3F, 0x80 | code >> 6 & 0x3F, 0x80 | code & 0x3F);
  }
  return new Uint8Array(bytes);
}
