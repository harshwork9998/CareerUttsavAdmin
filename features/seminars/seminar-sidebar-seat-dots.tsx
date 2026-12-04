import { INK, LINE } from "@/features/dashboard/dashboard-ui";

export function SeminarSidebarSeatDots({
  occupied,
  filled,
  capacity,
}: {
  occupied: boolean[];
  filled: number;
  capacity: number;
}) {
  if (capacity <= 0) return null;

  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-1.5"
      aria-label={`${filled} of ${capacity} panel seats filled`}
    >
      <span className="inline-flex items-center gap-0.5">
        {occupied.map((isFilled, index) => (
          <span
            key={index}
            className="h-2 w-2 rounded-full"
            style={{
              background: isFilled ? INK.secondary : "transparent",
              border: `1px solid ${isFilled ? INK.secondary : LINE.strong}`,
            }}
          />
        ))}
      </span>
      <span className="text-[10px] font-medium" style={{ color: INK.muted }}>
        {filled}/{capacity} filled
      </span>
    </div>
  );
}