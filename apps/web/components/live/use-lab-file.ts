"use client";

import { useRef, useState } from "react";

// A replacement invalidates the old selection immediately. File.text() may
// complete out of order, so only the latest selection may update the preview.
export function useLabFile<T>(parse: (text: string) => T[], maxBytes: number, sizeError: string) {
  const version = useRef(0);
  const [rows, setRows] = useState<T[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  function clear() {
    version.current++;
    setRows([]);
    setName("");
    setError(null);
    setReading(false);
  }

  async function select(file: File) {
    clear();
    const selected = version.current;
    if (file.size > maxBytes) {
      setError(sizeError);
      return;
    }
    setReading(true);
    try {
      const text = await file.text();
      if (version.current !== selected) return;
      setRows(parse(text));
      setName(file.name);
    } catch (failure) {
      if (version.current === selected) {
        setError(failure instanceof Error ? failure.message : "The file could not be read.");
      }
    } finally {
      if (version.current === selected) setReading(false);
    }
  }

  return { rows, setRows, name, error, reading, clear, select };
}
