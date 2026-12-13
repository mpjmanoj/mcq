import { redirect } from "next/navigation";

// The host screen lives at /admin.
export default function HostRedirect() {
  redirect("/admin");
}
