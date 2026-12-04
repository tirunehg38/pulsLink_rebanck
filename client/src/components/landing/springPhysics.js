import { useEffect, useRef, useState } from 'react';

/**
 * Lightweight damped harmonic spring hook for 2D/3D UI motion.
 * Solves F = -k * (x - target) - c * v on requestAnimationFrame.
 */
export function useSpringValues(
  initialValues,
  targetValues,
  { stiffness = 130, damping = 16, mass = 1, precision = 0.001 } = {}
) {
  const [values, setValues] = useState(initialValues);
  const stateRef = useRef({
    current: { ...initialValues },
    velocity: Object.fromEntries(Object.keys(initialValues).map((k) => [k, 0])),
    target: { ...targetValues }
  });
  const rafRef = useRef(null);
  const lastTimeRef = useRef(null);

  useEffect(() => {
    stateRef.current.target = { ...targetValues };

    const step = (timestamp) => {
      if (lastTimeRef.current == null) {
        lastTimeRef.current = timestamp;
      }
      const dt = Math.min((timestamp - lastTimeRef.current) / 1000, 0.032);
      lastTimeRef.current = timestamp;

      const { current, velocity, target } = stateRef.current;
      let moving = false;
      const next = { ...current };

      for (const key of Object.keys(current)) {
        const x = current[key];
        const v = velocity[key] || 0;
        const tgt = target[key] ?? x;

        const force = -stiffness * (x - tgt);
        const dampingForce = -damping * v;
        const accel = (force + dampingForce) / mass;

        const nextV = v + accel * dt;
        const nextX = x + nextV * dt;

        if (Math.abs(nextX - tgt) > precision || Math.abs(nextV) > precision) {
          moving = true;
          next[key] = nextX;
          velocity[key] = nextV;
        } else {
          next[key] = tgt;
          velocity[key] = 0;
        }
      }

      stateRef.current.current = next;
      setValues(next);

      if (moving) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        lastTimeRef.current = null;
      }
    };

    if (!rafRef.current) {
      lastTimeRef.current = null;
      rafRef.current = requestAnimationFrame(step);
    }

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [targetValues, stiffness, damping, mass, precision]);

  return values;
}
