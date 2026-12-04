import { INK } from "@/features/dashboard/dashboard-ui";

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

  const navy = INK.primary;

  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-2"
      aria-label={`${filled} of ${capacity} panel seats filled`}
    >
      <span className="inline-flex items-center gap-1.5">
        {occupied.map((isFilled, index) => (
          <span
            key={index}
            className="h-[19px] w-[19px] shrink-0 rounded-full"
            style={{
              background: isFilled ? navy : "transparent",
              border: isFilled
                ? `2px solid ${navy}`
                : `2px solid ${INK.secondary}`,
              boxSizing: "border-box",
            }}
          />
        ))}
      </span>
      <span className="text-xs font-semibold" style={{ color: INK.muted }}>
        {filled}/{capacity} filled
      </span>
    </div>
  );
}