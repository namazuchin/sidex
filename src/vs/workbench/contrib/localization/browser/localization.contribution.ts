/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { Language } from '../../../../base/common/platform.js';
import { Categories } from '../../../../platform/action/common/actionCommonCategories.js';
import { ILocaleService } from '../../../services/localization/common/locale.js';

registerAction2(
	class ConfigureDisplayLanguageAction extends Action2 {
		constructor() {
			super({
				id: 'workbench.action.configureLocale',
				title: localize2('configureLocale', 'Configure Display Language'),
				category: Categories.Preferences,
				f1: true
			});
		}

		async run(accessor: ServicesAccessor): Promise<void> {
			const quickInputService = accessor.get(IQuickInputService);
			const localeService = accessor.get(ILocaleService);
			const current = Language.value();
			const pick = await quickInputService.pick(
				[{ id: 'en', label: 'English' }, { id: 'ja', label: '日本語' }].map(item => ({
					...item,
					description: current === item.id ? localize('activeLanguage', 'Current') : undefined
				})),
				{ placeHolder: localize('chooseDisplayLanguage', 'Select Display Language') }
			);
			if (pick) {
				await localeService.setLocale(pick);
			}
		}
	}
);
