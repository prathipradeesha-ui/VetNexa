import { emailSchema } from '@vetnexa/shared';
import type { PrismaClient } from '../../generated/prisma/client';
import { issueTemporaryPassword } from './password-reset';

export const SET_PASSWORD_USAGE = `Usage: set-password <email> [--note "<why it was reset>"]

Gives the account a new random temporary password and prints it once. It is for the project
owner, working on the server itself, to get back into an account (for example a demo account
whose password was forgotten). It behaves exactly like an administrator's reset:

  - the old password and every signed-in session stop working;
  - the account can do nothing except choose its own password at the next sign-in;
  - the reset is logged (identity check: COMMAND_LINE) with the note, never the password.

A password typed on the command line would be kept in the shell history, so none is accepted.
For any other user's forgotten password, use Administration > Users > Temporary password,
which requires an identity check first.`;

export interface CommandResult {
  exitCode: number;
  /** Lines for the person running the command. */
  output: string[];
}

const usageError = (problem: string): CommandResult => ({
  exitCode: 2,
  output: [problem, '', SET_PASSWORD_USAGE],
});

/** Reads the command-line arguments and resets the password. Kept apart from the script so
 * it can be tested. */
export async function runSetPassword(prisma: PrismaClient, args: string[]): Promise<CommandResult> {
  if (args.includes('--help') || args.includes('-h')) {
    return { exitCode: 0, output: [SET_PASSWORD_USAGE] };
  }

  const positional: string[] = [];
  let note = 'Reset with the set-password command on the server.';
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--note') {
      const value = args[i + 1]?.trim();
      if (!value) return usageError('--note needs some text after it.');
      note = value.slice(0, 300);
      i += 1;
    } else if (arg.startsWith('-')) {
      return usageError(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length === 0) return usageError('Give the email address of the account.');
  if (positional.length > 1) {
    return usageError(
      'Only an email address is accepted. Passwords are never typed on the command line; ' +
        'a random temporary password is printed instead.',
    );
  }

  const email = emailSchema.safeParse(positional[0]);
  if (!email.success) return usageError(`Not a valid email address: ${positional[0]}`);

  const user = await prisma.user.findUnique({ where: { email: email.data } });
  if (!user) return { exitCode: 1, output: [`No account uses ${email.data}.`] };

  const password = await issueTemporaryPassword(prisma, {
    userId: user.id,
    adminId: null,
    identityCheck: 'COMMAND_LINE',
    note,
  });

  const output = [
    `Temporary password for ${email.data}: ${password}`,
    'It is shown only now. Sign in with it and choose a new password straight away.',
    'Every session for this account has been signed out.',
  ];
  if (user.status === 'SUSPENDED') {
    output.push(
      'Note: this account is suspended, so it cannot sign in until an administrator reactivates it.',
    );
  }
  return { exitCode: 0, output };
}
