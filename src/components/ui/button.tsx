import type { ComponentProps } from "@solidjs/web";
import { omit } from "solid-js";
import { cx } from "@/lib/utils";

const base =
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const variants = {
  default:
    "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
  outline:
    "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
  ghost:
    "border-transparent hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
};

const sizes = {
  lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
  "icon-lg": "size-9",
};

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size: keyof typeof sizes;
};

const buttonClass = (
  variant: keyof typeof variants | undefined,
  size: keyof typeof sizes,
) => `${base} ${variants[variant ?? "default"]} ${sizes[size]}`;

function Button(props: ButtonProps) {
  const rest = omit(props, "class", "variant", "size");
  return (
    <button
      type="button"
      data-slot="button"
      class={cx(buttonClass(props.variant, props.size), props.class)}
      {...rest}
    />
  );
}

export { Button, buttonClass, type ButtonProps };
