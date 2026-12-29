import { createContext, useContext } from 'react'
import {Home2Icon as I0H} from '@solar-icons/react/linear/home-2'
import {UserIdIcon as I00} from '@solar-icons/react/linear/user-id'
import {UsersGroupRoundedIcon as I01} from '@solar-icons/react/linear/users-group-rounded'
import {CalendarMarkIcon as I0S} from '@solar-icons/react/linear/calendar-mark'
import {ChartSquareIcon as I02} from '@solar-icons/react/linear/chart-square'
import {DocumentsIcon as I03} from '@solar-icons/react/linear/documents'
import {GiftIcon as I05} from '@solar-icons/react/linear/gift'
import {Home2Icon as I1H} from '@solar-icons/react/bold-duotone/home-2'
import {UserIdIcon as I10} from '@solar-icons/react/bold-duotone/user-id'
import {UsersGroupRoundedIcon as I11} from '@solar-icons/react/bold-duotone/users-group-rounded'
import {CalendarMarkIcon as I1S} from '@solar-icons/react/bold-duotone/calendar-mark'
import {ChartSquareIcon as I12} from '@solar-icons/react/bold-duotone/chart-square'
import {DocumentsIcon as I13} from '@solar-icons/react/bold-duotone/documents'
import {GiftIcon as I15} from '@solar-icons/react/bold-duotone/gift'
import {Home2Icon as I2H} from '@solar-icons/react/bold/home-2'
import {UserIdIcon as I20} from '@solar-icons/react/bold/user-id'
import {UsersGroupRoundedIcon as I21} from '@solar-icons/react/bold/users-group-rounded'
import {CalendarMarkIcon as I2S} from '@solar-icons/react/bold/calendar-mark'
import {ChartSquareIcon as I22} from '@solar-icons/react/bold/chart-square'
import {DocumentsIcon as I23} from '@solar-icons/react/bold/documents'
import {GiftIcon as I25} from '@solar-icons/react/bold/gift'
export const sets = [
  {Главная: I0H, Клиенты: I00, Группы: I01, Смены: I0S, Отчёты: I02, Документы: I03, Аренда: I05},
  {Главная: I1H, Клиенты: I10, Группы: I11, Смены: I1S, Отчёты: I12, Документы: I13, Аренда: I15},
  {Главная: I2H, Клиенты: I20, Группы: I21, Смены: I2S, Отчёты: I22, Документы: I23, Аренда: I25}
]
export const Style = createContext({index:1, select:(_i:number)=>{}})
export function IconOptions(){
  const {index, select}=useContext(Style)
  return <div className="options">
    <h3>Иконки меню и аренды</h3>
    {sets.map((set,i)=><button type="button" key={i} aria-pressed={i===index} onClick={()=>select(i)}>
      <span>{['Контурные','Двухтоновые','Сплошные'][i]}</span>
      {Object.values(set).map((Icon,j)=><Icon size={22} key={j}/>)}
    </button>)}
    <small>Solar Icons · 480 Design · CC BY 4.0</small>
  </div>
}
