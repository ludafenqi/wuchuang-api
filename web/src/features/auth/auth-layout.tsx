/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Link } from '@tanstack/react-router'
import { ArrowRight, Boxes, Code2, Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()

  return (
    <div className='wcai-auth relative grid min-h-svh max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'>
      <Link
        to='/'
        className='wcai-auth-brand absolute top-6 left-5 z-10 flex max-w-[60%] min-w-0 items-center gap-2 transition-opacity hover:opacity-80 sm:top-8 sm:left-10'
      >
        <div className='relative h-8 w-8'>
          {loading ? (
            <Skeleton className='absolute inset-0 rounded-full' />
          ) : (
            <img
              src={logo}
              alt={t('Logo')}
              className='h-8 w-8 rounded-full object-cover'
            />
          )}
        </div>
        {loading ? (
          <Skeleton className='h-6 w-24' />
        ) : (
          <h1 className='text-xl font-medium'>{systemName}</h1>
        )}
      </Link>
      <aside className='wcai-auth-story hidden min-w-0 flex-col justify-center px-12 pt-32 pb-16 lg:flex xl:px-20'>
        <p className='mb-5 text-xs font-medium tracking-[0.16em] uppercase'>
          {t('Unified AI infrastructure')}
        </p>
        <p className='wcai-auth-story-title max-w-lg text-4xl leading-tight font-semibold tracking-tight text-balance xl:text-5xl'>
          {t('Models at your fingertips')}
        </p>
        <p className='mt-6 max-w-md text-base leading-relaxed opacity-80'>
          {t('Build, connect, and scale your AI applications.')}
        </p>
        <div
          className='wcai-auth-flow mt-12 grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl border p-5'
          aria-hidden='true'
        >
          <div className='flex min-w-0 flex-col gap-3'>
            <Code2 className='size-6' />
            <span className='text-xs'>{t('Your application')}</span>
          </div>
          <ArrowRight className='size-5 opacity-50' />
          <div className='flex min-w-0 flex-col gap-3'>
            <Network className='size-6' />
            <span className='text-sm font-semibold break-words'>
              {systemName}
            </span>
          </div>
          <div className='col-span-3 mt-3 flex items-center gap-3 border-t pt-4 text-xs'>
            <Boxes className='size-5' />
            <span>OpenAI · Claude · Gemini · DeepSeek</span>
          </div>
        </div>
      </aside>
      <main className='wcai-auth-content flex min-w-0 items-center justify-center px-5 pt-28 pb-12 sm:px-10 lg:py-28'>
        <div className='wcai-auth-panel mx-auto flex w-full max-w-[420px] flex-col justify-center space-y-2'>
          {children}
        </div>
      </main>
    </div>
  )
}
