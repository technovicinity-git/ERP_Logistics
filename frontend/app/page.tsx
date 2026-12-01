import { redirect } from "next/navigation";

// proxy.ts redirects "/" optimistically; this is the fallback.
export default function Home() {
  redirect("/login");
}
