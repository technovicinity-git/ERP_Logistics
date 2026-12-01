"use client";

import { useActionState, useState } from "react";
import { CalendarClockIcon, MapPinIcon, XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { rescueAction, type RescueState } from "@/app/actions/public";

export function RescueForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<RescueState, FormData>(rescueAction.bind(null, token), null);
  const [choice, setChoice] = useState<"reschedule" | "pin" | "cancel">("reschedule");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  if (state?.ok) {
    return <p className="rounded-xl border border-status-good/40 bg-status-good/10 p-4 text-base">{state.message}</p>;
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="choice" value={choice} />
      <div className="grid gap-2">
        <Button type="button" size="lg" className="h-14 justify-start text-base" variant={choice === "reschedule" ? "default" : "outline"} onClick={() => setChoice("reschedule")}>
          <CalendarClockIcon aria-hidden /> Deliver again
        </Button>
        <Button type="button" size="lg" className="h-14 justify-start text-base" variant={choice === "pin" ? "default" : "outline"} onClick={() => setChoice("pin")}>
          <MapPinIcon aria-hidden /> Fix my location pin
        </Button>
        <Button type="button" size="lg" className="h-14 justify-start text-base" variant={choice === "cancel" ? "destructive" : "outline"} onClick={() => setChoice("cancel")}>
          <XCircleIcon aria-hidden /> Cancel this order
        </Button>
      </div>

      {choice === "reschedule" && (
        <fieldset className="space-y-2">
          <legend className="mb-1 font-medium">Pick a slot</legend>
          {[
            ["tomorrow-am", "Tomorrow, 9 am – 1 pm"],
            ["tomorrow-pm", "Tomorrow, 2 pm – 7 pm"],
            ["day-after", "Day after tomorrow, any time"],
          ].map(([v, l]) => (
            <label key={v} className="flex min-h-12 items-center gap-3 rounded-lg border px-3 has-checked:border-primary has-checked:bg-primary/5">
              <input type="radio" name="slot" value={v} defaultChecked={v === "tomorrow-am"} className="size-5" /> {l}
            </label>
          ))}
        </fieldset>
      )}

      {choice === "pin" && (
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full"
            onClick={() =>
              navigator.geolocation.getCurrentPosition(
                (p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoError(null); },
                () => setGeoError("Location permission denied. You can still reschedule."),
                { enableHighAccuracy: true, timeout: 10000 },
              )
            }
          >
            Use my current location
          </Button>
          {coords && <p className="text-sm text-muted-foreground">Location captured ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})</p>}
          {geoError && <p className="text-sm text-status-critical">{geoError}</p>}
          <input type="hidden" name="lat" value={coords?.lat ?? ""} />
          <input type="hidden" name="lng" value={coords?.lng ?? ""} />
        </div>
      )}

      {choice === "cancel" && <p className="text-sm text-muted-foreground">The parcel will go back to the seller, and any prepaid amount is refunded by the seller.</p>}

      {state?.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" className="h-14 w-full text-base" disabled={pending || (choice === "pin" && !coords)}>
        {pending ? "Saving…" : "Confirm"}
      </Button>
    </form>
  );
}
