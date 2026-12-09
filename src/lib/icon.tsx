import type { IconNode } from "lucide";
import type { ComponentProps } from "@solidjs/web";
import { omit } from "solid-js";
import { cn } from "@/lib/utils";

const toMarkup = (node: IconNode) =>
  node
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ")}/>`,
    )
    .join("");
const cache = new WeakMap<IconNode, string>();

export function Icon(props: ComponentProps<"svg"> & { icon: IconNode }) {
  const rest = omit(props, "icon", "class");
  const markup = () => {
    let m = cache.get(props.icon);
    if (!m) cache.set(props.icon, (m = toMarkup(props.icon)));
    return m;
  };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={cn("lucide", props.class as string)}
      innerHTML={markup()}
      {...rest}
    />
  );
}
