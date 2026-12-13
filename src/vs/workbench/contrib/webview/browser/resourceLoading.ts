/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { VSBufferReadableStream } from '../../../../base/common/buffer.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { isUNC } from '../../../../base/common/extpath.js';
import { Schemas } from '../../../../base/common/network.js';
import { URI } from '../../../../base/common/uri.js';
import {
	FileOperationError,
	FileOperationResult,
	IFileService,
	IWriteFileOptions,
	FileSystemProviderCapabilities
} from '../../../../platform/files/common/files.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IUriIdentityService } from '../../../../platform/uriIdentity/common/uriIdentity.js';
import { getWebviewContentMimeType } from '../../../../platform/webview/common/mimeTypes.js';

export namespace WebviewResourceResponse {
	export enum Type {
		Success,
		Failed,
		AccessDenied,
		NotModified
	}

	export class StreamSuccess {
		readonly type = Type.Success;

		constructor(
			public readonly stream: VSBufferReadableStream,
			public readonly etag: string | undefined,
			public readonly mtime: number | undefined,
			public readonly mimeType: string
		) {}
	}

	export const Failed = { type: Type.Failed } as const;
	export const AccessDenied = { type: Type.AccessDenied } as const;

	export class NotModified {
		readonly type = Type.NotModified;

		constructor(
			public readonly mimeType: string,
			public readonly mtime: number | undefined
		) {}
	}

	export type StreamResponse = StreamSuccess | typeof Failed | typeof AccessDenied | NotModified;
}

export async function loadLocalResource(
	requestUri: URI,
	options: {
		ifNoneMatch: string | undefined;
		roots: ReadonlyArray<URI>;
	},
	uriIdentityService: IUriIdentityService,
	fileService: IFileService,
	logService: ILogService,
	token: CancellationToken
): Promise<WebviewResourceResponse.StreamResponse> {
	let resourceToLoad = getResourceToLoad(requestUri, options.roots, uriIdentityService);

	logService.trace(
		`Webview.loadLocalResource - trying to load resource. requestUri=${requestUri}, resourceToLoad=${resourceToLoad}`
	);

	if (!resourceToLoad) {
		logService.trace(
			`Webview.loadLocalResource - access denied. requestUri=${requestUri}, resourceToLoad=${resourceToLoad}`
		);
		return WebviewResourceResponse.AccessDenied;
	}

	const mime = getWebviewContentMimeType(requestUri); // Use the original path for the mime

	try {
		if (fileService.hasCapability(resourceToLoad, FileSystemProviderCapabilities.FileRealpath)) {
			const realResource = await fileService.realpath(resourceToLoad);
			let contained = false;
			for (const root of options.roots) {
				if (!realResource || root.scheme !== realResource.scheme || root.authority !== realResource.authority) {
					continue;
				}
				const realRoot = await fileService.realpath(root).catch(() => undefined);
				if (realRoot && containsResource(realRoot, realResource, uriIdentityService)) {
					contained = true;
					break;
				}
			}
			if (!realResource || !contained) {
				return WebviewResourceResponse.AccessDenied;
			}
			resourceToLoad = realResource;
		}
		const result = await fileService.readFileStream(resourceToLoad, { etag: options.ifNoneMatch }, token);
		logService.trace(`Webview.loadLocalResource - Loaded. requestUri=${requestUri}, resourceToLoad=${resourceToLoad}`);
		return new WebviewResourceResponse.StreamSuccess(result.value, result.etag, result.mtime, mime);
	} catch (err) {
		if (err instanceof FileOperationError) {
			const result = err.fileOperationResult;

			// NotModified status is expected and can be handled gracefully
			if (result === FileOperationResult.FILE_NOT_MODIFIED_SINCE) {
				logService.trace(
					`Webview.loadLocalResource - not modified. requestUri=${requestUri}, resourceToLoad=${resourceToLoad}`
				);
				return new WebviewResourceResponse.NotModified(mime, (err.options as IWriteFileOptions | undefined)?.mtime);
			}
		}

		// Otherwise the error is unexpected.
		logService.error(
			`Webview.loadLocalResource - Error using fileReader. requestUri=${requestUri}, resourceToLoad=${resourceToLoad}`
		);
		return WebviewResourceResponse.Failed;
	}
}

export function getResourceToLoad(
	requestUri: URI,
	roots: ReadonlyArray<URI>,
	uriIdentityService: IUriIdentityService
): URI | undefined {
	// SideX has no VS Code remote-agent file provider that can determine the remote OS.
	if (requestUri.scheme === Schemas.vscodeRemote) {
		return undefined;
	}

	const normalize = (uri: URI) => uriIdentityService.extUri.normalizePath(
		uri.scheme === Schemas.file ? uri : uri.with({ path: uri.path.replace(/\\/g, '/') })
	);
	const normalized = normalize(requestUri);
	const resource = normalized.with({ query: '', fragment: '' });
	for (const root of roots) {
		if (containsResource(normalize(root), resource, uriIdentityService)) {
			return normalized;
		}
	}
	return undefined;
}

function containsResource(root: URI, resource: URI, uriIdentityService: IUriIdentityService): boolean {
	if (uriIdentityService.extUri.isEqual(root, resource, /* ignoreFragment */ true)) {
		return false;
	}

	if (root.scheme !== resource.scheme || root.authority !== resource.authority) {
		return false;
	}

	// Compare unc paths case-insensitively
	if (root.scheme === Schemas.file && isUNC(root.fsPath)) {
		if (resource.scheme === Schemas.file && isUNC(resource.fsPath)) {
			return uriIdentityService.extUri.isEqualOrParent(
				resource.with({
					path: resource.path.toLowerCase(),
					authority: resource.authority.toLowerCase()
				}),
				root.with({
					path: root.path.toLowerCase(),
					authority: root.authority.toLowerCase()
				}),
				/* ignoreFragment */ true
			);
		}
		return false;
	}

	return uriIdentityService.extUri.isEqualOrParent(resource, root, /* ignoreFragment */ true);
}
