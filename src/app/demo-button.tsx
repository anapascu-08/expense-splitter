import { startDemo } from "@/app/auth-actions";
import { FeedbackForm } from "@/app/feedback-form";
import { SubmitButton } from "@/app/submit-button";

export function DemoButton({
  variant = "default",
}: {
  variant?: "default" | "primary";
}) {
  return (
    <FeedbackForm action={startDemo}>
      <SubmitButton variant={variant} pendingLabel="Se pregătește…">
        Încearcă demo
      </SubmitButton>
    </FeedbackForm>
  );
}
