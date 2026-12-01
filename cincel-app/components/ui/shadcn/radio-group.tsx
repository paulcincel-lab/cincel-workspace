"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group"
import { Radio as RadioPrimitive } from "@base-ui/react/radio"

import { cn } from "@/lib/utils"

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive>) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("grid gap-2", className)}
      {...props}
    />
  )
}

const radioGroupItemVariants = cva(
  "shrink-0 border border-border bg-background outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
  {
    variants: {
      variant: {
        default: "aspect-square size-4 rounded-full data-[checked]:border-primary",
        card: "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg p-3 text-left text-sm data-[checked]:border-primary data-[checked]:bg-primary-tint data-[checked]:ring-2 data-[checked]:ring-primary",
        chip: "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm data-[checked]:border-secondary-border data-[checked]:bg-secondary data-[checked]:text-secondary-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function RadioGroupItem({
  className,
  variant = "default",
  children,
  ...props
}: React.ComponentProps<typeof RadioPrimitive.Root> &
  VariantProps<typeof radioGroupItemVariants>) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      data-variant={variant}
      className={cn(radioGroupItemVariants({ variant }), className)}
      {...props}
    >
      {variant === "default" ? (
        <RadioPrimitive.Indicator
          data-slot="radio-group-indicator"
          className="flex items-center justify-center"
        >
          <span className="block size-2 rounded-full bg-primary" />
        </RadioPrimitive.Indicator>
      ) : (
        children
      )}
    </RadioPrimitive.Root>
  )
}

export { RadioGroup, RadioGroupItem, radioGroupItemVariants }
