import { toast } from '@/hooks/use-toast';

// Error toast function using shadcn/ui toast
export const errorToast = (message: string) => {
  toast({
    variant: 'destructive',
    title: 'Error',
    description: message,
  });
};

export const fatFingerError = () => {
  errorToast('Order amount exceeds fat finger protection');
};
