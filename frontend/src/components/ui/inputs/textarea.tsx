"use client";

import { forwardRef, TextareaHTMLAttributes } from "react";
import { cn } from "@/utils/cn";
import { Tone } from "@/components/ui/tone";
import {
  FIELD_BASE,
  FieldSize,
  fieldClassName,
} from "@/components/ui/inputs/field-styles";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  theme?: Tone;
  size?: FieldSize;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(
    { theme = "surface", size = "md", className, ...props },
    ref
  ) {
    return (
      <textarea
        ref={ref}
        className={cn(
          FIELD_BASE,
          "w-full",
          fieldClassName(theme, size),
          theme === "terminal" && "resize-y font-mono",
          className
        )}
        {...props}
      />
    );
  }
);

export default Textarea;
