import type { ComponentProps } from "@solidjs/web";
import { omit } from "solid-js";
import { cx } from "@/lib/utils";

function ButtonGroup(props: ComponentProps<"div">) {
  const rest = omit(props, "class");
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation="horizontal"
      class={cx(
        "flex w-fit items-stretch *:focus-visible:relative *:focus-visible:z-10 has-[>[data-slot=button-group]]:gap-2 has-[select[aria-hidden=true]:last-child]:[&>[data-slot=select-trigger]:last-of-type]:rounded-r-lg [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1 *:data-slot:rounded-r-none [&>[data-slot]:not(:has(~[data-slot]))]:rounded-r-lg! [&>[data-slot]~[data-slot]]:rounded-l-none [&>[data-slot]~[data-slot]]:border-l-0",
        props.class,
      )}
      {...rest}
    />
  );
}

export { ButtonGroup };
