import { describe, expect, it } from 'vitest';

import { parseVkUploadServerError } from './vkUploadError.js';

describe('parseVkUploadServerError', () => {
  it('извлекает код и описание из HTTP 200 JSON-ответа VK', () => {
    expect(
      parseVkUploadServerError({
        error: 15,
        error_descr: "Access denied: User can't upload docs to this group",
      })
    ).toEqual({
      code: 15,
      message: "Access denied: User can't upload docs to this group",
    });
  });

  it('преобразует числовой код, пришедший строкой', () => {
    expect(
      parseVkUploadServerError({ error: '100', error_descr: 'Invalid' })
    ).toEqual({ code: 100, message: 'Invalid' });
  });

  it('разбирает JSON-строку', () => {
    expect(
      parseVkUploadServerError(
        '{"error":15,"error_descr":"Access denied"}'
      )
    ).toEqual({ code: 15, message: 'Access denied' });
  });

  it('возвращает null для успешного ответа без error/error_descr', () => {
    expect(parseVkUploadServerError({ file: 'uploaded-file' })).toBeNull();
    expect(parseVkUploadServerError(null)).toBeNull();
    expect(parseVkUploadServerError('not json')).toBeNull();
  });

  it('использует запасной текст, если error_descr пустой', () => {
    expect(parseVkUploadServerError({ error: 15, error_descr: '  ' })).toEqual(
      { code: 15, message: 'VK не указал описание ошибки' }
    );
  });
});
