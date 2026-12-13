import { Event } from '../../../../base/common/event.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { DisablementReason, IUpdateService, State } from '../../../../platform/update/common/update.js';

export interface IUpdateProvider {
	checkForUpdate(): Promise<boolean>;
}

class SidexUpdateService implements IUpdateService {
	declare readonly _serviceBrand: undefined;

	readonly state = State.Disabled(DisablementReason.ManuallyDisabled);
	readonly onStateChange = Event.None;

	constructor(@INotificationService private readonly notificationService: INotificationService) {}

	async isLatestVersion(): Promise<undefined> { return undefined; }

	async checkForUpdates(explicit: boolean): Promise<void> {
		if (explicit) {
			this.notificationService.info('Automatic updates are disabled in this SideX fork.');
		}
	}

	async downloadUpdate(): Promise<void> {}
	async applyUpdate(): Promise<void> {}
	async quitAndInstall(): Promise<void> {}
	async _applySpecificUpdate(_packagePath: string): Promise<void> {}
	async setInternalOrg(_internalOrg: string | undefined): Promise<void> {}
}

registerSingleton(IUpdateService, SidexUpdateService, InstantiationType.Delayed);
