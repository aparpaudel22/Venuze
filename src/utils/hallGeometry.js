const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Deterministic spatial seat coordinate generator.
 * ZERO automatic middle aisles: walkways appear ONLY where admin adds them:
 *  - row.aisleAfterCols:
 *      0             = left-side walking area before column 1
 *      1..seatCount-1 = vertical aisle after that specific column
 *      seatCount     = right-side walking area after last column
 *  - row.walkwayBefore / row.walkwayAfter + row.walkwayGapMeters (horizontal walkway between rows)
 */
export function computeHallSeats(hall) {
  if (!hall || !hall.dimensions || !Array.isArray(hall.rows)) return [];

  const { dimensions, rows } = hall;
  const slopeTan = Math.tan((Number(dimensions.floorInclinationDeg) || 0) * DEG_TO_RAD);
  const screenCenterY =
    (Number(dimensions.screenElevationMeters) || 1.5) +
    (Number(dimensions.screenHeightMeters) || 5.5) / 2;
  const aisleW = Math.max(0.4, Number(dimensions.aisleWidthMeters) || 1.15);
  const rowSpacing = Math.max(0.7, Number(dimensions.rowSpacingMeters) || 1.0);
  const seatSpacing = Math.max(0.45, Number(dimensions.seatSpacingMeters) || 0.72);
  const firstRowDist = Number(dimensions.firstRowDistanceMeters) || 4.5;
  const lastRowDist = Number(dimensions.lastRowDistanceMeters) || 16.0;

  const defaultRowSpan = Math.max(rows.length - 1, 1);
  const baseStepZ = (lastRowDist - firstRowDist) / defaultRowSpan;

  let cumulativeExtraZ = 0;
  const computed = [];

  rows.forEach((row, rowIndex) => {
    const gapSize = Math.max(0.4, Number(row.walkwayGapMeters) || 1.2);
    if (row.walkwayBefore) {
      cumulativeExtraZ += gapSize;
    }

    const baseZ = firstRowDist + rowIndex * baseStepZ + cumulativeExtraZ;
    const baseY = Math.max(0, rowIndex * rowSpacing * slopeTan);

    const aisles = Array.isArray(row.aisleAfterCols)
      ? Array.from(new Set(row.aisleAfterCols.map(Number)))
      : [];
    const hasLeftWalkway = aisles.includes(0);
    const hasRightWalkway = aisles.includes(row.seatCount);
    const innerAisleCount = aisles.filter((c) => c >= 1 && c < row.seatCount).length;

    const totalSeatWidth =
      Math.max(0, row.seatCount - 1) * seatSpacing + innerAisleCount * aisleW;
    // Shift seats gently if admin placed a walking corridor on only one side
    const sideShift =
      (hasLeftWalkway ? aisleW / 2 : 0) - (hasRightWalkway ? aisleW / 2 : 0);

    const startX = -totalSeatWidth / 2 + sideShift + (Number(row.offsetX) || 0);
    let cursorX = startX;

    for (let col = 1; col <= row.seatCount; col++) {
      const overrideCat = row.customCells?.[col];
      const category = overrideCat ?? row.category ?? "platinum";
      const hasAisleAfter = aisles.includes(col) && col < row.seatCount;

      if (category !== "aisle") {
        const halfW = totalSeatWidth / 2;
        const normalizedX =
          halfW > 0
            ? Math.max(-1, Math.min(1, (cursorX - (Number(row.offsetX) || 0)) / halfW))
            : 0;

        const curveOffsetZ = -(Number(row.curveDepthMeters) || 0) * (1 - normalizedX * normalizedX);
        const seatZ = baseZ - curveOffsetZ;
        const seatX = cursorX;
        const seatY = baseY;

        const eyeOffset =
          category === "recliner" ? 1.12 : category === "accessible" ? 1.24 : 1.16;
        const eyeY = seatY + eyeOffset;

        const dx = 0 - seatX;
        const dz = 0 - seatZ;
        const rotationY = Math.atan2(dx, dz);

        const distHoriz = Math.hypot(seatX, seatZ);
        const dy = screenCenterY - eyeY;
        const distanceToScreenM = Math.hypot(distHoriz, dy);
        const horizontalAngleDeg = Math.abs(Math.atan2(seatX, seatZ) * RAD_TO_DEG);
        const verticalAngleDeg = Math.atan2(dy, distHoriz) * RAD_TO_DEG;

        const screenHalfW = (Number(dimensions.screenWidthMeters) || 12) / 2;
        const angleToLeft = Math.atan2(-screenHalfW - seatX, seatZ);
        const angleToRight = Math.atan2(screenHalfW - seatX, seatZ);
        const horizFovDeg = Math.abs(angleToRight - angleToLeft) * RAD_TO_DEG;
        const idealFovPenalty = Math.abs(horizFovDeg - 42) * 0.45;
        const offAxisPenalty = horizontalAngleDeg * 0.6;
        const steepVertPenalty = Math.max(0, Math.abs(verticalAngleDeg) - 12) * 1.4;
        const rawVisibility = Math.round(
          Math.max(
            64,
            Math.min(100, 100 - offAxisPenalty - steepVertPenalty - idealFovPenalty * 0.35)
          )
        );

        const rowPrice = Number(row.priceNpr) || 510;
        const priceNpr =
          category === "recliner"
            ? Math.max(rowPrice, 990)
            : category === "premium"
            ? Math.max(rowPrice, 790)
            : category === "accessible"
            ? Math.min(rowPrice, 450)
            : rowPrice;

        computed.push({
          id: `${row.rowLabel}${col}`,
          rowLabel: row.rowLabel,
          rowIndex,
          colNumber: col,
          category,
          priceNpr,
          x: Number(seatX.toFixed(3)),
          y: Number(seatY.toFixed(3)),
          z: Number(seatZ.toFixed(3)),
          eyeY: Number(eyeY.toFixed(3)),
          rotationY: Number(rotationY.toFixed(4)),
          distanceToScreenM: Number(distanceToScreenM.toFixed(2)),
          horizontalAngleDeg: Number(horizontalAngleDeg.toFixed(1)),
          verticalAngleDeg: Number(verticalAngleDeg.toFixed(1)),
          screenVisibilityPct: rawVisibility,
          hasAisleAfter,
        });
      }

      cursorX += seatSpacing + (hasAisleAfter ? aisleW : 0);
    }

    if (row.walkwayAfter) {
      cumulativeExtraZ += gapSize;
    }
  });

  return computed;
}

export function countSellableSeats(hall) {
  return computeHallSeats(hall).filter((s) => s.category !== "blocked" && s.category !== "aisle")
    .length;
}

/**
 * Returns real-world architectural placement summary (used before 3D / 360° generation).
 */
export function getHallLayoutMeasurements(hall) {
  const seats = computeHallSeats(hall);
  const dims = hall?.dimensions || {};
  const maxRowZ = seats.reduce((m, s) => Math.max(m, s.z), 0);
  const minSeatX = seats.reduce((m, s) => Math.min(m, s.x), 0);
  const maxSeatX = seats.reduce((m, s) => Math.max(m, s.x), 0);
  const spanWidthM = seats.length > 0 ? Number((maxSeatX - minSeatX).toFixed(2)) : 0;

  let totalColumnWalkways = 0;
  let totalSideWalkways = 0;
  let totalRowWalkways = 0;

  (hall?.rows || []).forEach((row) => {
    const aisles = Array.isArray(row.aisleAfterCols) ? row.aisleAfterCols : [];
    totalColumnWalkways += aisles.filter((c) => c >= 1 && c < row.seatCount).length;
    if (aisles.includes(0)) totalSideWalkways += 1;
    if (aisles.includes(row.seatCount)) totalSideWalkways += 1;
    if (row.walkwayBefore) totalRowWalkways += 1;
    if (row.walkwayAfter) totalRowWalkways += 1;
  });

  return {
    sellableSeats: seats.filter((s) => s.category !== "blocked" && s.category !== "aisle").length,
    spanWidthM,
    maxRowZ: Number(maxRowZ.toFixed(2)),
    hallWidthM: Number(dims.widthMeters) || 0,
    hallLengthM: Number(dims.lengthMeters) || 0,
    widthOverflow: spanWidthM > (Number(dims.widthMeters) || 0) - 0.8,
    depthOverflow: maxRowZ > (Number(dims.lengthMeters) || 0) - 0.6,
    totalColumnWalkways,
    totalSideWalkways,
    totalRowWalkways,
  };
}

export function getHallWalkBounds(hall) {
  const { dimensions } = hall;
  return {
    minX: -dimensions.widthMeters / 2 + 0.9,
    maxX: dimensions.widthMeters / 2 - 0.9,
    minZ: 1.8,
    maxZ: dimensions.lengthMeters - 1.2,
    floorHeightAtZ: (z) => {
      const start = dimensions.firstRowDistanceMeters;
      const slopeTan = Math.tan(dimensions.floorInclinationDeg * DEG_TO_RAD);
      if (z <= start) return 0;
      const maxRise = Math.max(0, (hall.rows.length - 1) * dimensions.rowSpacingMeters * slopeTan);
      const frac = Math.min(1, (z - start) / Math.max(1, dimensions.lastRowDistanceMeters - start));
      return frac * maxRise;
    },
  };
}

export function formatNpr(amount) {
  return `NPR ${Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getScreenAngleLabel(deg) {
  if (deg <= 8) return "Dead Center";
  if (deg <= 18) return "Near Center";
  if (deg <= 30) return "Moderate Angle";
  return "Side Angle";
}