import { registerDecorator } from 'class-validator';
import type { ValidationArguments } from 'class-validator';

export function MatchesPassword(): PropertyDecorator {
  return (target, property) => {
    registerDecorator({
      name: 'matchesPassword',
      target: target.constructor,
      propertyName: String(property),
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          return (
            typeof value === 'string' && value === (args.object as { password?: string }).password
          );
        },
        defaultMessage: () => 'Passwords must match',
      },
    });
  };
}
