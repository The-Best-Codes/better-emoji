import type { ComponentProps, JSX } from "@solidjs/web";
import { omit } from "solid-js";
import * as M from "@kobalte/core/dropdown-menu";
import { Check } from "lucide";
import { Icon } from "@/lib/icon";
import { cx } from "@/lib/utils";

const DropdownMenu = M.Root;
const DropdownMenuTrigger = M.Trigger;
const DropdownMenuRadioGroup = M.RadioGroup;

function DropdownMenuContent(props: ComponentProps<typeof M.Content>) {
  const rest = omit(props, "class");
  return (
    <M.Portal>
      <M.Content
        data-slot="dropdown-menu-content"
        class={cx(
          "z-50 max-h-(--kb-popper-content-available-height) min-w-32 origin-(--kb-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-expanded:animate-in data-expanded:fade-in-0 data-expanded:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95",
          props.class,
        )}
        {...rest}
      />
    </M.Portal>
  );
}

function DropdownMenuItem(
  props: ComponentProps<typeof M.Item> & {
    inset?: boolean;
    variant?: "default" | "destructive";
  },
) {
  const rest = omit(props, "class", "inset", "variant");
  return (
    <M.Item
      data-slot="dropdown-menu-item"
      data-inset={props.inset || undefined}
      data-variant={props.variant ?? "default"}
      class={cx(
        "group/dropdown-menu-item relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
        props.class,
      )}
      {...rest}
    />
  );
}

function DropdownMenuRadioItem(
  props: ComponentProps<typeof M.RadioItem> & { inset?: boolean },
) {
  const rest = omit(props, "class", "inset", "children");
  return (
    <M.RadioItem
      closeOnSelect
      data-slot="dropdown-menu-radio-item"
      data-inset={props.inset || undefined}
      class={cx(
        "relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        props.class,
      )}
      {...rest}
    >
      <span
        class="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <M.ItemIndicator>
          <Icon icon={Check} />
        </M.ItemIndicator>
      </span>
      {props.children as JSX.Element}
    </M.RadioItem>
  );
}

function DropdownMenuSeparator(props: ComponentProps<typeof M.Separator>) {
  const rest = omit(props, "class");
  return (
    <M.Separator
      data-slot="dropdown-menu-separator"
      class={cx("-mx-1 my-1 h-px border-0 bg-border", props.class)}
      {...rest}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
};
