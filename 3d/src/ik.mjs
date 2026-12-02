const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

export function solvePlanarTwoBone(dx, dy, upperLength = 0.5, lowerLength = 0.43) {
  for (const [name, value] of Object.entries({ dx, dy, upperLength, lowerLength })) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new TypeError(`${name} must be a finite number`);
    }
  }
  if (upperLength <= 0 || lowerLength <= 0) {
    throw new RangeError("bone lengths must be greater than zero");
  }

  const rawDistance = Math.hypot(dx, dy);
  const minimumReach = Math.abs(upperLength - lowerLength);
  const maximumReach = upperLength + lowerLength;
  const epsilon = Math.min(1e-5, maximumReach / 1000);
  const distance = clamp(rawDistance, minimumReach + epsilon, maximumReach - epsilon);
  const targetAngle = Math.atan2(dx, -dy);
  const shoulderCosine = clamp(
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance),
    -1,
    1
  );
  const elbowCosine = clamp(
    (distance ** 2 - upperLength ** 2 - lowerLength ** 2) / (2 * upperLength * lowerLength),
    -1,
    1
  );

  return Object.freeze({
    shoulder: targetAngle - Math.acos(shoulderCosine),
    elbow: Math.PI - Math.acos(elbowCosine),
    distance,
    reachable: rawDistance >= minimumReach && rawDistance <= maximumReach
  });
}
