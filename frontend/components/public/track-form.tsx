import Form from "next/form";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** GET form to /track?id=… (works without JavaScript; next/form prefetches the results route). */
export function TrackForm({ defaultValue, size = "lg", className }: { defaultValue?: string; size?: "lg" | "default"; className?: string }) {
  return (
    <Form action="/track" className={cn("flex w-full flex-col gap-2 sm:flex-row", className)} role="search" aria-label="Track your order">
      <label htmlFor="track-id" className="sr-only">
        Order, booking or tracking number
      </label>
      <div className="relative flex-1">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="track-id"
          name="id"
          required
          defaultValue={defaultValue}
          placeholder="e.g. SO-2648100, NXP-260001 or NX9400000IN"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={30}
          className={cn("pl-9 font-mono uppercase placeholder:normal-case placeholder:font-sans", size === "lg" && "h-12 text-base")}
        />
      </div>
      <Button type="submit" size="lg" className={cn(size === "lg" && "h-12 px-6 text-base")}>
        Track
      </Button>
    </Form>
  );
}
